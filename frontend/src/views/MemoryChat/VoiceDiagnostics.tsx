import { useState } from "react";

export default function VoiceDiagnostics() {
  const [results, setResults] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);

  const runTest = async () => {
    setTesting(true);
    setResults([]);

    const log = (message: string) =>
      setResults((current) => [...current, message]);

    log(`Secure context: ${window.isSecureContext}`);
    log(`MediaDevices API: ${!!navigator.mediaDevices}`);
    log(`getUserMedia: ${!!navigator.mediaDevices?.getUserMedia}`);
    log(`AudioWorkletNode: ${typeof AudioWorkletNode}`);
    log(`AudioContext: ${typeof AudioContext}`);

    let stream: MediaStream | null = null;

    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter((device) => device.kind === "audioinput");
        log(`Audio input devices before permission: ${inputs.length}`);
        inputs.forEach((device, index) =>
          log(`Input ${index + 1}: ${device.label || "Unnamed device"}`),
        );
      }

      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      log("Microphone access: SUCCESS");

      stream.getAudioTracks().forEach((track) => {
        log(`Track: ${track.label || "Unnamed"}`);
        log(`Track state: ${track.readyState}`);
        log(`Track enabled: ${track.enabled}`);
      });

      if (navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter((device) => device.kind === "audioinput");
        log(`Audio input devices: ${inputs.length}`);

        inputs.forEach((device, index) =>
          log(`Input ${index + 1}: ${device.label || "Unnamed device"}`),
        );
      }

      const context = new AudioContext();
      log(`AudioContext state: ${context.state}`);
      log(`AudioWorklet available: ${!!context.audioWorklet}`);
      await context.close();
    } catch (error) {
      const e = error as DOMException;
      log(`MICROPHONE ERROR: ${e.name}: ${e.message}`);
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      setTesting(false);
    }
  };

  return (
    <main style={{ padding: 24, fontFamily: "Arial", color: "inherit" }}>
      <h1>MemoSphere Voice Diagnostics</h1>
      <button onClick={runTest} disabled={testing}>
        {testing ? "Testing..." : "Test Microphone"}
      </button>
      <pre style={{ whiteSpace: "pre-wrap", marginTop: 20, fontSize: 16 }}>
        {results.join("\n")}
      </pre>
    </main>
  );
}
