"""
Real-time TensorRT inference wrapper for pose_classifier_final2.

Loads the pre-built TensorRT engine (pose_classifier_final2.engine) and runs
low-latency inference on the Jetson GPU. Input: float32 feature vector of
length 35 (same feature order the original sklearn MLPClassifier was trained
on). Output: (label:str, probabilities:np.ndarray[8]).

Usage:
    from pose_trt_infer import PoseTRTClassifier
    clf = PoseTRTClassifier()
    label, proba = clf.predict(feature_vector)          # single sample
    labels, probas = clf.predict_batch(feature_matrix)  # batch of N samples

Standalone smoke test:
    python3 pose_trt_infer.py
"""
import json
import os

import numpy as np
import tensorrt as trt
from cuda import cudart

_HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE_PATH = os.path.join(_HERE, "pose_classifier_final2.engine")
LABELS_PATH = os.path.join(_HERE, "pose_classifier_final2_labels.json")

TRT_LOGGER = trt.Logger(trt.Logger.WARNING)


def _cuda_check(err):
    if isinstance(err, tuple):
        err = err[0]
    if err != cudart.cudaError_t.cudaSuccess:
        raise RuntimeError(f"CUDA error: {err}")


class PoseTRTClassifier:
    def __init__(self, engine_path: str = ENGINE_PATH, labels_path: str = LABELS_PATH,
                 max_batch: int = 32, n_features: int = 35):
        with open(labels_path, "r") as f:
            self.classes = json.load(f)

        self.n_features = n_features
        self.n_classes = len(self.classes)
        self.max_batch = max_batch

        trt.init_libnvinfer_plugins(TRT_LOGGER, "")
        runtime = trt.Runtime(TRT_LOGGER)
        with open(engine_path, "rb") as f:
            self.engine = runtime.deserialize_cuda_engine(f.read())
        self.context = self.engine.create_execution_context()

        self.input_name = self.engine.get_tensor_name(0)
        self.output_name = self.engine.get_tensor_name(1)

        status, self.stream = cudart.cudaStreamCreate()
        _cuda_check(status)

        # Pre-allocate host/device buffers for the maximum batch size we'll use.
        in_bytes = max_batch * n_features * np.dtype(np.float32).itemsize
        out_bytes = max_batch * self.n_classes * np.dtype(np.float32).itemsize

        status, self.d_input = cudart.cudaMalloc(in_bytes)
        _cuda_check(status)
        status, self.d_output = cudart.cudaMalloc(out_bytes)
        _cuda_check(status)

        self.h_input = cudart.cudaHostAlloc(in_bytes, cudart.cudaHostAllocDefault)[1]
        self.h_output = cudart.cudaHostAlloc(out_bytes, cudart.cudaHostAllocDefault)[1]
        self._h_input_view = np.ctypeslib.as_array(
            (np.ctypeslib.ctypes.c_float * (max_batch * n_features)).from_address(int(self.h_input))
        ).reshape(max_batch, n_features)
        self._h_output_view = np.ctypeslib.as_array(
            (np.ctypeslib.ctypes.c_float * (max_batch * self.n_classes)).from_address(int(self.h_output))
        ).reshape(max_batch, self.n_classes)

        self.context.set_tensor_address(self.input_name, int(self.d_input))
        self.context.set_tensor_address(self.output_name, int(self.d_output))

    def _run(self, x: np.ndarray) -> np.ndarray:
        batch = x.shape[0]
        if batch > self.max_batch:
            raise ValueError(f"batch {batch} exceeds max_batch {self.max_batch}")

        self.context.set_input_shape(self.input_name, (batch, self.n_features))
        self._h_input_view[:batch] = x.astype(np.float32, copy=False)

        in_bytes = batch * self.n_features * 4
        out_bytes = batch * self.n_classes * 4

        _cuda_check(cudart.cudaMemcpyAsync(
            self.d_input, self.h_input, in_bytes,
            cudart.cudaMemcpyKind.cudaMemcpyHostToDevice, self.stream))
        self.context.execute_async_v3(self.stream)
        _cuda_check(cudart.cudaMemcpyAsync(
            self.h_output, self.d_output, out_bytes,
            cudart.cudaMemcpyKind.cudaMemcpyDeviceToHost, self.stream))
        _cuda_check(cudart.cudaStreamSynchronize(self.stream))

        return self._h_output_view[:batch].copy()

    def predict(self, features):
        """features: 1D array-like of length n_features -> (label:str, proba:np.ndarray[n_classes])"""
        x = np.asarray(features, dtype=np.float32).reshape(1, -1)
        proba = self._run(x)[0]
        label = self.classes[int(np.argmax(proba))]
        return label, proba

    def predict_batch(self, features):
        """features: 2D array-like (N, n_features) -> (labels:list[str], proba:np.ndarray[N, n_classes])"""
        x = np.asarray(features, dtype=np.float32)
        proba = self._run(x)
        labels = [self.classes[i] for i in np.argmax(proba, axis=1)]
        return labels, proba

    def close(self):
        cudart.cudaFreeHost(self.h_input)
        cudart.cudaFreeHost(self.h_output)
        cudart.cudaFree(self.d_input)
        cudart.cudaFree(self.d_output)
        cudart.cudaStreamDestroy(self.stream)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


if __name__ == "__main__":
    import time

    clf = PoseTRTClassifier()
    rng = np.random.RandomState(0)
    x = rng.randn(clf.n_features).astype(np.float32)

    label, proba = clf.predict(x)
    print("label:", label)
    print("proba:", proba)

    # Warm up then measure single-sample latency.
    for _ in range(50):
        clf.predict(x)
    N = 1000
    t0 = time.perf_counter()
    for _ in range(N):
        clf.predict(x)
    t1 = time.perf_counter()
    print(f"Average end-to-end latency over {N} runs: {(t1 - t0) / N * 1000:.4f} ms")
    clf.close()
