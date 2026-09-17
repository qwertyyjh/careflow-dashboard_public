# 팀장 TensorRT 자세 분류기

이 폴더의 네 파일은 팀장이 전달한 ZIP을 수정 없이 푼 사본입니다. 원본 ZIP은 보존합니다.

- 실제 실행: `pose_classifier_final2.engine`
- 실행 래퍼: `pose_trt_infer.py`
- 클래스 순서: `pose_classifier_final2_labels.json`
- 다른 TensorRT 환경에서 재변환할 때 참고: `pose_classifier_final2.onnx`

`model_fusion.py`가 17개 관절에서 정확히 35개 입력값을 만들고 래퍼의
`PoseTRTClassifier.predict()`를 호출합니다. 첫 값은 골반 중심이 웹사이트에서
설정한 침대 구역 안에 있으면 1, 아니면 0입니다. 나머지는 프레임 너비·높이에
대해 0~1로 정규화한 COCO 관절 17개의 x, y입니다. 신뢰도 0.35 미만 관절은
원본 CSV의 누락 관절 표현과 같이 0, 0으로 넣습니다.

파일 지문이 `../SHA256SUMS` 또는 코드에 기록한 값과 다르면 서비스를 시작하지
않습니다. TensorRT 엔진은 팀장이 만든 대상 Jetson의 CUDA/TensorRT 조합에서만
실행 확인해야 합니다. 이 Mac에서는 엔진을 실행하지 않았습니다.
