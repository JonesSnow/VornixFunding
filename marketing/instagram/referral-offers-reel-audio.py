"""Generate original music for the VORNIX referral Reel."""

import math
import random
import struct
import wave
from pathlib import Path

RATE = 32000
DURATION = 15
random.seed(101)
samples = [0.0] * (RATE * DURATION)


def add(start, duration, sound):
    first = int(start * RATE)
    count = min(int(duration * RATE), len(samples) - first)
    for i in range(max(0, count)):
        t = i / RATE
        samples[first + i] += sound(t, duration)


notes = (55.0, 65.41, 49.0, 73.42, 55.0, 65.41)
for bar, bass in enumerate(notes):
    at = bar * 2.5
    add(at, 2.42, lambda t, d, f=bass: .12 * math.sin(2 * math.pi * f * t) * min(t * 6, 1) * (1 - t / d) ** .55)
    for multiplier in (2, 3, 4):
        add(at, 2.32, lambda t, d, f=bass * multiplier: .013 * math.sin(2 * math.pi * f * t) * min(t * 3, 1) * (1 - t / d))

for beat in range(30):
    at = beat * .5
    add(at, .28, lambda t, d: .22 * math.sin(2 * math.pi * (58 + 80 * math.exp(-t * 36)) * t) * math.exp(-t * 17))
    if beat % 2:
        noise = [random.uniform(-1, 1) for _ in range(int(.09 * RATE))]
        add(at, .09, lambda t, d, n=noise: .028 * n[min(int(t * RATE), len(n) - 1)] * math.exp(-t * 50))

for marker in (2.5, 5, 7.5, 10, 12.5):
    noise = [random.uniform(-1, 1) for _ in range(int(.22 * RATE))]
    add(marker, .22, lambda t, d, n=noise: .048 * n[min(int(t * RATE), len(n) - 1)] * (1 - t / d) ** 2)

peak = max(abs(x) for x in samples)
fade = int(.45 * RATE)
for i in range(fade):
    samples[-fade + i] *= (fade - i) / fade

output = Path(__file__).with_name("referral-offers-reel-audio.wav")
with wave.open(str(output), "wb") as wav:
    wav.setnchannels(1)
    wav.setsampwidth(2)
    wav.setframerate(RATE)
    wav.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, x / peak * .8)) * 32767)) for x in samples))
print(output)
