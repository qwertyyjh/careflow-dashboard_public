import {encodeNonByteStringHeaderCharacters} from './header-value.mjs';

const nativeSet = Headers.prototype.set;
const nativeAppend = Headers.prototype.append;

Headers.prototype.set = function setByteStringHeader(name, value) {
  return nativeSet.call(this, name, encodeNonByteStringHeaderCharacters(value));
};

Headers.prototype.append = function appendByteStringHeader(name, value) {
  return nativeAppend.call(this, name, encodeNonByteStringHeaderCharacters(value));
};
