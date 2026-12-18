import { getAppLocale, m } from '../i18n';
import {
  hasNativeVoice,
  isNativeAndroid,
  speakNative,
  stopNativeSpeech,
  stopNativeVibration,
  vibrateNative,
} from '../platform';
import { pattern, type Prompt } from './prompts';

function voices() {
  const fil = getAppLocale() === 'fil';
  const langPattern = fil ? /^(fil|tl)(-|$)/i : /^en(-|$)/i;
  try {
    return window.speechSynthesis?.getVoices().filter((v) => v.localService && langPattern.test(v.lang)) ?? [];
  } catch {
    return [];
  }
}
export function localVoice() {
  const available = voices();
  if (getAppLocale() === 'fil') {
    return (
      available.find((v) => v.lang.toLowerCase() === 'fil-ph') ??
      available.find((v) => v.lang.toLowerCase() === 'tl-ph') ??
      available[0]
    );
  }
  return available.find((v) => v.lang.toLowerCase() === 'en-ph') ?? available[0];
}

function missingVoiceMessage(): string {
  return getAppLocale() === 'fil' ? m.guide_fil_no_voice() : m.guide_clips();
}

// Owned by one page. Never store a voice choice or a prompt across walks.
export class Alerts {
  private audio?: AudioContext;
  private clip?: HTMLAudioElement;
  private speech?: SpeechSynthesisUtterance;
  private timer?: number;
  private candidate?: SpeechSynthesisVoice;
  private confirmed?: SpeechSynthesisVoice;
  private nodes: OscillatorNode[] = [];
  private playSeq = 0;
  private probeSeq = 0;
  private closed = false;
  private nativeVoiceAvailable: boolean | null = null;
  private inFlightProbe?: Promise<boolean | null>;
  volume = 1;
  rate = 1;
  constructor(
    public enabled: boolean,
    public buzz: boolean,
    private feedback: (message: string) => void,
  ) {}

  configure(options: Partial<Pick<Alerts, 'enabled' | 'buzz' | 'volume' | 'rate'>>) {
    Object.assign(this, options);
    if (options.enabled === false) this.confirmed = this.candidate = undefined;
  }
  unlock() {
    if (!this.enabled) return;
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume().catch(() => {});
    } catch {
      /* Text and vibration work without Web Audio. */
    }
  }

  private retry = false;
  private changed = () => {
    if (this.retry && localVoice()) {
      this.test();
      return;
    }
    const selected = this.confirmed ?? this.candidate;
    if (selected && !voices().includes(selected)) {
      this.cancel(false);
      this.candidate = this.confirmed = undefined;
      this.feedback(missingVoiceMessage());
    }
  };
  /**
   * Whether the Android phone has a Filipino voice: true or false once known, null on the web,
   * in English, or before the check answers. Never filled in from an English voice.
   */
  get filipinoVoice(): boolean | null {
    return this.nativeVoiceAvailable;
  }

  listen() {
    this.closed = false;
    window.speechSynthesis?.addEventListener?.('voiceschanged', this.changed);
    voices();
    void this.probeVoice();
  }

  async probeVoice(): Promise<boolean | null> {
    if (!isNativeAndroid() || getAppLocale() !== 'fil') {
      this.nativeVoiceAvailable = null;
      return null;
    }
    if (this.inFlightProbe) return this.inFlightProbe;
    const seq = ++this.probeSeq;
    const probe = hasNativeVoice('fil-PH')
      .then((available) => {
        if (this.closed || seq !== this.probeSeq || getAppLocale() !== 'fil') {
          return available;
        }
        this.nativeVoiceAvailable = available;
        if (available === false && this.enabled) {
          this.feedback(m.guide_fil_no_voice());
        }
        return available;
      })
      .finally(() => {
        if (this.inFlightProbe === probe) {
          this.inFlightProbe = undefined;
        }
      });
    this.inFlightProbe = probe;
    return probe;
  }
  cancel(stopBuzz = true) {
    this.playSeq++;
    this.retry = false;
    clearTimeout(this.timer);
    if (isNativeAndroid()) {
      void stopNativeSpeech();
      if (stopBuzz && this.buzz) void stopNativeVibration();
    }
    if (this.speech) {
      this.speech.onerror = this.speech.onend = this.speech.onstart = null;
      this.speech = undefined;
      window.speechSynthesis?.cancel();
    }
    if (this.clip) {
      this.clip.onerror = this.clip.onplaying = null;
      this.clip.pause();
      this.clip = undefined;
    }
    this.nodes.forEach((node) => node.stop());
    this.nodes = [];
    if (stopBuzz && this.buzz && !isNativeAndroid()) navigator.vibrate?.(0);
  }

  close() {
    this.closed = true;
    this.probeSeq++;
    this.inFlightProbe = undefined;
    window.speechSynthesis?.removeEventListener?.('voiceschanged', this.changed);
    this.cancel();
    void this.audio?.close().catch(() => {});
    this.audio = undefined;
  }

  test(recorded = false) {
    this.enabled = true;
    this.unlock();
    if (isNativeAndroid() && !recorded) {
      this.probeSeq++;
      this.confirmed = this.candidate = undefined;
      this.feedback('');
      this.play({ id: 'test', text: m.settings_sample() });
      this.retry = false;
      return;
    }
    this.confirmed = undefined;
    this.candidate = recorded ? undefined : localVoice();
    this.feedback(this.candidate ? '' : missingVoiceMessage());
    this.play({ id: 'test', text: m.settings_sample() });
    this.retry = !recorded && !this.candidate;
  }
  confirm() {
    this.confirmed = this.candidate && voices().includes(this.candidate) ? this.candidate : undefined;
    this.feedback(this.confirmed ? m.guide_confirmed() : missingVoiceMessage());
  }

  play({ id, text }: Prompt) {
    this.cancel();
    const seq = this.playSeq;
    const [notes, duration, buzz] = pattern(id);
    if (this.buzz) {
      if (isNativeAndroid()) void vibrateNative(buzz);
      else navigator.vibrate?.(buzz);
    }
    if (!this.enabled) return;

    const tone = () => {
      const ctx = this.audio;
      if (!ctx) return;
      notes.forEach((hz, i) => {
        const at = ctx.currentTime + (i * (duration + 75)) / 1000;
        const osc = ctx.createOscillator(),
          gain = ctx.createGain();
        osc.frequency.value = hz;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.19 * this.volume, at + 0.01);
        gain.gain.linearRampToValueAtTime(0, at + duration / 1000);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + duration / 1000);
        this.nodes.push(osc);
      });
    };
    const recording = () => {
      this.candidate = this.confirmed = undefined;
      // Never play English MP3 recordings when Filipino is active; fall back straight to earcons + vibration.
      if (getAppLocale() === 'fil') {
        this.feedback(m.guide_fil_no_voice());
        tone();
        return;
      }
      this.feedback(m.guide_clips());
      let clip: HTMLAudioElement | undefined;
      const failed = () => {
        if (this.clip !== clip) return;
        const retry = this.retry;
        this.cancel(false);
        this.retry = retry;
        this.feedback(m.guide_tones());
        tone();
      };
      try {
        clip = this.clip = new Audio('/guidance/' + id + '.mp3');
        clip.volume = this.volume;
        clip.playbackRate = this.rate;
        this.timer = window.setTimeout(failed, 2200);
        clip.onplaying = () => clearTimeout(this.timer);
        clip.onerror = failed;
        void clip.play().catch(failed);
      } catch {
        failed();
      }
    };
    if (isNativeAndroid()) {
      const lang = getAppLocale() === 'fil' ? 'fil-PH' : 'en-PH';
      // Known missing Filipino voice: go straight to tones and text instead of a round trip per prompt.
      // The sample ('test') always asks again, so a voice installed mid-walk is picked up.
      if (lang === 'fil-PH' && id !== 'test' && this.nativeVoiceAvailable === false) {
        recording();
        return;
      }
      void speakNative({ text, lang, rate: this.rate, volume: this.volume }).then((spoken) => {
        if (this.playSeq !== seq) return;
        if (spoken) {
          if (lang === 'fil-PH') this.nativeVoiceAvailable = true;
          if (id === 'test') this.feedback(m.guide_confirmed());
          return;
        }
        if (lang === 'fil-PH') this.nativeVoiceAvailable = false;
        recording();
      });
      return;
    }
    const voice = id === 'test' ? this.candidate : this.confirmed;
    if (!voice?.localService || !voices().includes(voice) || !window.SpeechSynthesisUtterance) return recording();
    try {
      const utterance = (this.speech = new SpeechSynthesisUtterance(text));
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.volume = this.volume;
      utterance.rate = this.rate;
      const failed = () => {
        if (this.speech !== utterance) return;
        this.cancel(false);
        recording();
      };
      this.timer = window.setTimeout(failed, 2000);
      utterance.onstart = () => {
        clearTimeout(this.timer);
        if (id === 'test') this.feedback(m.guide_question());
      };
      utterance.onerror = failed;
      utterance.onend = () => {
        clearTimeout(this.timer);
        this.speech = undefined;
      };
      window.speechSynthesis.speak(utterance);
    } catch {
      this.cancel(false);
      recording();
    }
  }
}
