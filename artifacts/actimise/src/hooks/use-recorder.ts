import { useState, useRef, useCallback } from "react";

export type RecordMode = "audio" | "screen" | "screen+audio";

export interface UseRecorderReturn {
  mode: RecordMode;
  setMode: (mode: RecordMode) => void;
  recording: boolean;
  transcript: string;
  setTranscript: (t: string) => void;
  duration: number;
  fmt: (s: number) => string;
  screenshots: string[];
  hasScreenData: boolean;
  hasAudioData: boolean;
  start: () => Promise<void>;
  stop: () => void;
  reset: () => void;
}

function captureScaledScreenshot(video: HTMLVideoElement, canvas: HTMLCanvasElement): string {
  const MAX_W = 1024;
  const scale = video.videoWidth > MAX_W ? MAX_W / video.videoWidth : 1;
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.3);
}

export function useRecorder(): UseRecorderReturn {
  const [mode, setMode] = useState<RecordMode>("audio");
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [duration, setDuration] = useState(0);
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const recognitionRef = useRef<any>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const screenIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finalTranscriptRef = useRef("");

  const startSpeechRecognition = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = "en-GB";
    recognitionRef.current = r;
    finalTranscriptRef.current = "";
    r.onresult = (e: any) => {
      let final = finalTranscriptRef.current;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) { final += e.results[i][0].transcript + " "; finalTranscriptRef.current = final; }
        else interim += e.results[i][0].transcript;
      }
      setTranscript(final + (interim ? `[${interim}]` : ""));
    };
    r.onerror = () => {};
    try { r.start(); } catch {}
  }, []);

  const start = useCallback(async () => {
    setTranscript(""); setScreenshots([]); setDuration(0); finalTranscriptRef.current = "";

    if (mode === "screen" || mode === "screen+audio") {
      const screenStream = await (navigator.mediaDevices as any).getDisplayMedia({
        video: { frameRate: 2, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      screenStreamRef.current = screenStream;

      const video = document.createElement("video");
      video.srcObject = screenStream; video.muted = true;
      await video.play();
      videoRef.current = video;
      canvasRef.current = document.createElement("canvas");

      screenIntervalRef.current = setInterval(() => {
        if (!videoRef.current || !canvasRef.current || !videoRef.current.videoWidth) return;
        const shot = captureScaledScreenshot(videoRef.current, canvasRef.current);
        if (shot) setScreenshots(prev => [...prev, shot]);
      }, 5000);

      screenStream.getVideoTracks()[0]?.addEventListener("ended", () => {
        stop();
      });

      if (mode === "screen+audio") {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          audioStreamRef.current = micStream;
          const rec = new MediaRecorder(micStream);
          mediaRef.current = rec; rec.start();
        } catch {}
        startSpeechRecognition();
      }
    } else {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = micStream;
      const rec = new MediaRecorder(micStream);
      mediaRef.current = rec; rec.start();
      startSpeechRecognition();
    }

    setRecording(true);
    timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);
  }, [mode, startSpeechRecognition]);

  const stop = useCallback(() => {
    mediaRef.current?.stop();
    recognitionRef.current?.stop();
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    audioStreamRef.current?.getTracks().forEach(t => t.stop());
    if (timerRef.current) clearInterval(timerRef.current);
    if (screenIntervalRef.current) clearInterval(screenIntervalRef.current);
    if (videoRef.current && canvasRef.current && videoRef.current.videoWidth > 0) {
      const shot = captureScaledScreenshot(videoRef.current, canvasRef.current);
      if (shot) setScreenshots(prev => [...prev, shot]);
    }
    screenStreamRef.current = null; audioStreamRef.current = null;
    setRecording(false);
  }, []);

  const reset = useCallback(() => {
    stop();
    setTranscript(""); setScreenshots([]); setDuration(0); finalTranscriptRef.current = "";
  }, [stop]);

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const hasScreenData = screenshots.length > 0;
  const hasAudioData = transcript.trim().length > 0;

  return { mode, setMode, recording, transcript, setTranscript, duration, fmt, screenshots, hasScreenData, hasAudioData, start, stop, reset };
}
