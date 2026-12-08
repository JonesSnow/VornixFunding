"""Generate an original, short electronic bed for the VORNIX Reel."""

import math
import random
import struct
import wave
from pathlib import Path

RATE = 32000
DURATION = 12
random.seed(29)
samples = [0.0] * (RATE * DURATION)


def add(start, duration, sound):
    first = int(start * RATE)
    count = min(int(duration * RATE), len(samples) - first)
    for i in range(max(0, count)):
        t = i / RATE
        samples[first + i] += sound(t, duration)


for bar, bass in enumerate((55.0, 43.65, 49.0, 41.2, 55.0, 55.0)):
    at = bar * 2.0
    add(at, 1.92, lambda t, d, f=bass: .15 * math.sin(2 * math.pi * f * t) * min(t * 5, 1) * (1 - t / d) ** .6)
    for multiplier in (2, 3, 4):
        add(at, 1.9, lambda t, d, f=bass * multiplier: .018 * math.sin(2 * math.pi * f * t) * min(t * 2.5, 1) * (1 - t / d))

for beat in range(24):
    at = beat * .5
    add(at, .28, lambda t, d: .25 * math.sin(2 * math.pi * (55 + 70 * math.exp(-t * 32)) * t) * math.exp(-t * 17))
    if beat % 2:
        noise = [random.uniform(-1, 1) for _ in range(int(.09 * RATE))]
        add(at, .09, lambda t, d, n=noise: .035 * n[min(int(t * RATE), len(n) - 1)] * math.exp(-t * 50))

for marker in (2.4, 4.8, 7.2, 9.6):
    noise = [random.uniform(-1, 1) for _ in range(int(.21 * RATE))]
    add(marker, .21, lambda t, d, n=noise: .052 * n[min(int(t * RATE), len(n) - 1)] * (1 - t / d) ** 2)

peak = max(abs(x) for x in samples)
fade = int(.35 * RATE)
for i in range(fade):
    samples[-fade + i] *= (fade - i) / fade

output = Path(__file__).with_name("profession-reel-audio.wav")
with wave.open(str(output), "wb") as wav:
    wav.setnchannels(1)
    wav.setsampwidth(2)
    wav.setframerate(RATE)
    wav.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, x / peak * .8)) * 32767)) for x in samples))
print(output)
