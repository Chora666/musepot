// Batch samples on the audio thread so the main thread only receives ~12 messages/sec.
class DictationProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(1280);
    this.used = 0;
    this.port.onmessage = () => {
      this.port.postMessage(this.samples.slice(0, this.used));
      this.port.postMessage(null);
    };
  }
  process(inputs) {
    const mono = inputs[0][0];
    if (mono) for (const sample of mono) {
      this.samples[this.used++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      if (this.used === this.samples.length) {
        this.port.postMessage(this.samples);
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor('dictation', DictationProcessor);
