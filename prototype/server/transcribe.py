"""Decode a saved recording or a sequence of mono 16 kHz PCM segments."""
import base64
import subprocess
import sys
from pathlib import Path

runtime = Path(__file__).resolve().parents[1] / ".speech"
sys.path.insert(0, str(runtime / "packages"))
import numpy as np
import sherpa_onnx

model = runtime / "model"
recognizer = sherpa_onnx.OnlineRecognizer.from_transducer(
    tokens=str(model / "tokens.txt"),
    encoder=str(model / "encoder-epoch-99-avg-1.onnx"),
    decoder=str(model / "decoder-epoch-99-avg-1.onnx"),
    joiner=str(model / "joiner-epoch-99-avg-1.onnx"),
    num_threads=2,
)
def recognize(samples):
    stream = recognizer.create_stream()
    for chunk in samples:
        stream.accept_waveform(16000, chunk)
        while recognizer.is_ready(stream):
            recognizer.decode_stream(stream)
    stream.accept_waveform(16000, np.zeros(8000, dtype=np.float32))
    stream.input_finished()
    while recognizer.is_ready(stream):
        recognizer.decode_stream(stream)
    print(recognizer.get_result(stream).strip(), flush=True)


if sys.argv[1] == "--pcm":
    for line in sys.stdin.buffer:
        pcm = np.frombuffer(base64.b64decode(line), dtype="<i2")
        recognize([pcm.astype(np.float32) / 32768])
    sys.exit(0)

# Only decode the supplied audio. No intermediate files or network inputs.
command = ["ffmpeg", "-v", "error", "-protocol_whitelist", "pipe", "-i", "pipe:0",
           "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1"]
with open(sys.argv[1], "rb") as source, subprocess.Popen(command, stdin=source, stdout=subprocess.PIPE) as audio:
    recognize(np.frombuffer(chunk, dtype="<f4") for chunk in iter(lambda: audio.stdout.read(64000), b""))
    if audio.wait():
        sys.exit(1)
