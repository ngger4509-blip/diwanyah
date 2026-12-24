"use client";
// Arcade sounds synthesized with WebAudio, so there are no audio files to download.
import { store } from "./socket";

let ctx: AudioContext | null = null;

export const soundOn = () => store.get("sound") !== "off";
export const setSound = (on: boolean) => store.set("sound", on ? "on" : "off");

/** Browsers only allow audio after a tap; call this from a click. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {}
}

function tone(freq: number, at: number, length: number, type: OscillatorType, volume: number) {
  const osc = ctx!.createOscillator();
  const gain = ctx!.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, ctx!.currentTime + at);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx!.currentTime + at + length);
  osc.connect(gain).connect(ctx!.destination);
  osc.start(ctx!.currentTime + at);
  osc.stop(ctx!.currentTime + at + length);
}

function noise(at: number, length: number, volume: number, freq: number) {
  const size = Math.floor(ctx!.sampleRate * length);
  const buffer = ctx!.createBuffer(1, size, ctx!.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size);
  const src = ctx!.createBufferSource();
  const filter = ctx!.createBiquadFilter();
  const gain = ctx!.createGain();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  gain.gain.value = volume;
  src.buffer = buffer;
  src.connect(filter).connect(gain).connect(ctx!.destination);
  src.start(ctx!.currentTime + at);
}

export function play(sound: "tick" | "buzzer" | "drumroll" | "applause" | "pop") {
  if (!soundOn() || !ctx || ctx.state !== "running") return;
  if (sound === "tick") tone(1100, 0, 0.06, "square", 0.06);
  if (sound === "pop") tone(620, 0, 0.12, "triangle", 0.2);
  if (sound === "buzzer") { tone(140, 0, 0.5, "sawtooth", 0.18); tone(147, 0, 0.5, "sawtooth", 0.18); }
  if (sound === "drumroll") {
    for (let i = 0; i < 28; i++) noise(i * 0.045, 0.05, 0.15 + i * 0.012, 180);
    noise(1.3, 0.4, 0.7, 900);
  }
  if (sound === "applause") for (let i = 0; i < 90; i++) noise(Math.random() * 1.6, 0.03, 0.25, 1200 + Math.random() * 1800);
}
