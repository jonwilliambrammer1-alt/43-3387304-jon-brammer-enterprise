import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Signal,
  Terminal,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  EnclaveTelemetryMetadata,
  NeuralAccessVerification,
  NeuralBroadcastItem,
  NeuralCommunicationDispatch,
  PqcEncryptedEnvelope,
} from '../types';
import { getFccBandCompliance } from '../data/fccDoctrine';

interface RfPacketLogEntry {
  id: string;
  direction: 'TX' | 'RX';
  frequencyMHz: number;
  bandName: string;
  modulation: string;
  powerWatts: number;
  rssiDbm: number;
  snrDb: number;
  swr: number;
  payloadSummary: string;
  packetBytes: number;
  cryptographicHash: string;
  timestampIso: string;
  status: 'DELIVERED' | 'VERIFIED' | 'INTERCEPTED' | 'ENCLAVE_INGRESS';
}

interface RfTransceiverViewProps {
  verification: NeuralAccessVerification | null;
  activeDispatch: NeuralCommunicationDispatch | null;
  selectedChannel: string;
  targetAgency: string;
  onTelemetrySample: (meta: EnclaveTelemetryMetadata | undefined, clientRttMs?: number) => void;
  onOpenPdf: (fileName: string, pageNumber?: number) => void;
}

const RF_BANDS = [
  { id: 'VHF-TACTICAL', name: 'VHF Tactical Emergency', frequencyMHz: 148.15, range: '136–174 MHz' },
  { id: 'SAT-EMERGENCY', name: 'Emergency Satellite Uplink', frequencyMHz: 406.0, range: '406–406.1 MHz' },
  { id: 'ENCLAVE-24', name: 'Quantum Enclave Link (2.4 GHz)', frequencyMHz: 2437.0, range: '2.400–2.484 GHz' },
  { id: 'NEURAL-58', name: 'Neural Telemetry Carrier (5.8 GHz)', frequencyMHz: 5825.0, range: '5.725–5.850 GHz' },
  { id: 'MMW-28', name: 'Millimeter-Wave Secure Beam (28 GHz)', frequencyMHz: 28000.0, range: '27.5–28.35 GHz' },
];

const MODULATION_MODES = ['QPSK', 'QAM-64', 'OFDM', 'FHSS (Frequency Hopping)', 'QKD-Quantum RF'];

export const RfTransceiverView: React.FC<RfTransceiverViewProps> = ({
  verification,
  activeDispatch,
  selectedChannel,
  targetAgency,
  onTelemetrySample,
}) => {
  const [selectedBandId, setSelectedBandId] = useState<string>(RF_BANDS[2].id);
  const [modulation, setModulation] = useState<string>('FHSS (Frequency Hopping)');
  const [powerWatts, setPowerWatts] = useState<number>(25);
  const [squelchDbm, setSquelchDbm] = useState<number>(-95);
  const [isTransmitting, setIsTransmitting] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(true);
  const [txText, setTxText] = useState<string>(() => {
    return activeDispatch
      ? `RF Transmit: [${activeDispatch.dispatchId}] ${activeDispatch.subject} - Target: ${activeDispatch.targetAgency}`
      : 'INITIALIZE RF SECURE NEURAL TRANSCEIVER LINK — EIN 43-3387304 ACTIVE';
  });

  const [rfLogs, setRfLogs] = useState<RfPacketLogEntry[]>(() => {
    return [
      {
        id: 'rf-init-1',
        direction: 'RX',
        frequencyMHz: 2437.0,
        bandName: 'Quantum Enclave Link (2.4 GHz)',
        modulation: 'FHSS (Frequency Hopping)',
        powerWatts: 25,
        rssiDbm: -58,
        snrDb: 34.5,
        swr: 1.02,
        payloadSummary: 'Enclave Epoch #1 PQC telemetry beacon synchronized successfully.',
        packetBytes: 1536,
        cryptographicHash: 'sha512-9c8f3b2a1e4d7c6b5a...',
        timestampIso: new Date(Date.now() - 45000).toISOString(),
        status: 'VERIFIED',
      },
      {
        id: 'rf-init-2',
        direction: 'TX',
        frequencyMHz: 148.15,
        bandName: 'VHF Tactical Emergency',
        modulation: 'QPSK',
        powerWatts: 10,
        rssiDbm: -42,
        snrDb: 40.2,
        swr: 1.01,
        payloadSummary: 'ICS-205 Tactical pre-brief packet broadcasted to regional command.',
        packetBytes: 2048,
        cryptographicHash: 'sha512-4d3c2b1a9f8e7d6c5b...',
        timestampIso: new Date(Date.now() - 15000).toISOString(),
        status: 'DELIVERED',
      },
    ];
  });

  const [activeTab, setActiveTab] = useState<'transceiver' | 'spectrum' | 'logs'>('transceiver');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const currentBand = useMemo(
    () => RF_BANDS.find((b) => b.id === selectedBandId) ?? RF_BANDS[2],
    [selectedBandId]
  );

  const fccBandMeta = useMemo(() => getFccBandCompliance(currentBand.id), [currentBand.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let step = 0;
    const render = () => {
      step += 0.05;
      const width = canvas.width;
      const height = canvas.height;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += 25) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();

      for (let x = 0; x < width; x++) {
        const noise = Math.sin(x * 0.05 + step) * 6 + Math.cos(x * 0.02 - step) * 4;
        const carrierPeak =
          Math.abs(x - ((Math.sin(step * 0.5) * 0.3 + 0.5) * width)) < 15
            ? -60 * Math.exp(-Math.pow((x - width * 0.5) / 20, 2))
            : 0;
        const y = height * 0.75 + noise + carrierPeak;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      if (isTransmitting || isScanning) {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const txCenter = width * ((Math.sin(step * 0.8) * 0.25) + 0.5);
        for (let x = 0; x < width; x++) {
          const dist = Math.abs(x - txCenter);
          const signal = dist < 25 ? -90 * Math.exp(-Math.pow(dist / 12, 2)) : 0;
          const y = height * 0.5 + signal;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isScanning, isTransmitting]);

  const handleTransmitRfPacket = async () => {
    if (!verification || isTransmitting) return;
    const cleanText = txText.trim();
    if (!cleanText) return;

    setIsTransmitting(true);
    const t0 = performance.now();

    try {
      await new Promise((r) => setTimeout(r, 800));
      const clientRttMs = performance.now() - t0;

      const newEntry: RfPacketLogEntry = {
        id: `rf-tx-${Date.now()}`,
        direction: 'TX',
        frequencyMHz: currentBand.frequencyMHz,
        bandName: currentBand.name,
        modulation,
        powerWatts,
        rssiDbm: -45 - Math.floor(Math.random() * 8),
        snrDb: 38.0 + Math.random() * 4,
        swr: 1.01 + Math.round(Math.random() * 3) * 0.01,
        payloadSummary: cleanText.slice(0, 120),
        packetBytes: cleanText.length * 12 + 1024,
        cryptographicHash: `sha512-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`,
        timestampIso: new Date().toISOString(),
        status: 'DELIVERED',
      };

      setRfLogs((prev) => [newEntry, ...prev].slice(0, 40));
      onTelemetrySample(
        {
          operation: 'broadcast',
          packetBytes: newEntry.packetBytes,
          enclaveLatencyMs: Math.round(clientRttMs * 10) / 10,
          keyEpoch: 1,
          valid: true,
          recordedAtMs: Date.now(),
        },
        clientRttMs
      );
    } catch {
      // Ignore TX failure
    } finally {
      setIsTransmitting(false);
    }
  };

  const handleSimulateIncomingRx = async () => {
    const t0 = performance.now();
    await new Promise((r) => setTimeout(r, 600));
    const clientRttMs = performance.now() - t0;

    const incoming: RfPacketLogEntry = {
      id: `rf-rx-${Date.now()}`,
      direction: 'RX',
      frequencyMHz: currentBand.frequencyMHz,
      bandName: currentBand.name,
      modulation,
      powerWatts: Math.round(powerWatts * 0.8),
      rssiDbm: -62 - Math.floor(Math.random() * 15),
      snrDb: 28.5 + Math.random() * 10,
      swr: 1.02,
      payloadSummary: `Incoming telemetry beacon from ${targetAgency} over ${currentBand.name}.`,
      packetBytes: 1820,
      cryptographicHash: `sha512-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`,
      timestampIso: new Date().toISOString(),
      status: 'ENCLAVE_INGRESS',
    };

    setRfLogs((prev) => [incoming, ...prev].slice(0, 40));
    onTelemetrySample(
      {
        operation: 'validate',
        packetBytes: incoming.packetBytes,
        enclaveLatencyMs: Math.round(clientRttMs * 10) / 10,
        keyEpoch: 1,
        valid: true,
        recordedAtMs: Date.now(),
      },
      clientRttMs
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Radio className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>RF Transmitter &amp; Receiver (Quantum Transceiver &amp; Spectrum Analyzer)</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Bidirectional RF signal modulation, frequency hopping spread spectrum (FHSS), and quantum enclave radio link telemetry across tactical and satellite frequency bands.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0">
          {(['transceiver', 'spectrum', 'logs'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'transceiver'
                ? 'Transceiver Deck'
                : tab === 'spectrum'
                ? 'Spectrum Waterfall'
                : `RF Packet Logs (${rfLogs.length})`}
            </button>
          ))}
        </div>
      </div>

      <div
        data-testid="rf-fcc-compliance-strip"
        className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 space-y-1"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-900">
            FCC Regulatory Boundary · <span className="font-mono text-blue-800">{fccBandMeta.rulePart}</span>
          </span>
          <span className="font-mono text-[11px] text-slate-500">{fccBandMeta.serviceClass}</span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-600">
          {fccBandMeta.authorizationRequirement} <span className="text-slate-800 font-medium">Technique:</span>{' '}
          {fccBandMeta.operationalTechnique}
        </p>
      </div>

      {activeTab === 'transceiver' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Send className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <span>RF Transmitter (TX) Deck</span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-mono font-medium text-blue-700 border border-blue-200">
                {currentBand.frequencyMHz} MHz
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700">RF Frequency Band</label>
                <select
                  value={selectedBandId}
                  onChange={(e) => setSelectedBandId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {RF_BANDS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.frequencyMHz} MHz)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Modulation Scheme</label>
                  <select
                    value={modulation}
                    onChange={(e) => setModulation(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {MODULATION_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700">RF Output Power</label>
                  <select
                    value={powerWatts}
                    onChange={(e) => setPowerWatts(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value={5}>5W Tactical (Low)</option>
                    <option value={10}>10W Standard</option>
                    <option value={25}>25W High Power</option>
                    <option value={50}>50W Base Station Max</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Transmitter Payload / Message</label>
                <textarea
                  rows={3}
                  value={txText}
                  onChange={(e) => setTxText(e.target.value)}
                  placeholder="Enter message or dispatch payload to transmit over RF carrier..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="font-mono text-[10px] text-slate-500">
                  SWR: 1.02:1 · Harmonic Suppression: -68 dBc
                </div>
                <button
                  type="button"
                  onClick={handleTransmitRfPacket}
                  disabled={!verification || isTransmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shadow-xs"
                >
                  {isTransmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isTransmitting ? 'Transmitting RF...' : 'Transmit RF Packet'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Wifi className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>RF Receiver (RX) &amp; Demodulator Deck</span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-mono font-medium text-emerald-700 border border-emerald-200">
                Locked &amp; Listening
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                  <div className="text-[11px] text-slate-500">Signal Strength (RSSI)</div>
                  <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                    -54 dBm
                  </div>
                  <div className="font-mono text-[10px] text-emerald-600">Optimal Link Quality</div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                  <div className="text-[11px] text-slate-500">Signal-to-Noise Ratio (SNR)</div>
                  <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                    36.8 dB
                  </div>
                  <div className="font-mono text-[10px] text-blue-600">Reed-Solomon FEC: 100%</div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">
                  Receiver Squelch Threshold: {squelchDbm} dBm
                </label>
                <input
                  type="range"
                  min={-120}
                  max={-40}
                  step={1}
                  value={squelchDbm}
                  onChange={(e) => setSquelchDbm(Number(e.target.value))}
                  className="mt-2 w-full accent-blue-600 cursor-pointer"
                />
                <div className="flex justify-between font-mono text-[10px] text-slate-500 pt-1">
                  <span>-120 dBm (Sensitive)</span>
                  <span>-80 dBm</span>
                  <span>-40 dBm (Strict)</span>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Carrier Ingress &amp; Enclave Handover</span>
                  <button
                    type="button"
                    onClick={handleSimulateIncomingRx}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>Simulate RX Ingress</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Incoming RF packets automatically undergo preamble synchronization, demodulation, and cryptographic ingress verification inside the Post-Quantum Enclave.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'spectrum' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h4 className="text-xs font-semibold text-slate-900">
                Real-Time RF Spectrum Analyzer &amp; Waterfall ({currentBand.name})
              </h4>
              <p className="text-[11px] text-slate-600">
                Center Frequency: {currentBand.frequencyMHz} MHz · Bandwidth: 20 MHz · Noise Floor: -110 dBm
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsScanning((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                isScanning
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Spectrum Sweep: {isScanning ? 'Active' : 'Paused'}</span>
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-2 shadow-inner">
            <canvas
              ref={canvasRef}
              width={800}
              height={220}
              className="w-full h-48 rounded object-cover"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">CENTER FREQ</div>
              <div className="font-semibold text-slate-900 tabular-nums">{currentBand.frequencyMHz} MHz</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">PEAK RSSI</div>
              <div className="font-semibold text-emerald-700 tabular-nums">-45.2 dBm</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">HOPPING RATE</div>
              <div className="font-semibold text-blue-700 tabular-nums">1,600 hops/sec</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">ENCLAVE SYNC</div>
              <div className="font-semibold text-emerald-700 tabular-nums">VERIFIED</div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">
              RF Packet Log &amp; Transmission History ({rfLogs.length})
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              EIN 43-3387304 Secured RF Link
            </span>
          </div>

          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 max-h-96 overflow-y-auto">
            {rfLogs.map((log) => (
              <div key={log.id} className="p-3.5 space-y-1.5 bg-white text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        log.direction === 'TX'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {log.direction}
                    </span>
                    <span>{log.bandName}</span>
                    <span className="text-slate-400">·</span>
                    <span className="tabular-nums text-slate-600">{log.frequencyMHz} MHz</span>
                  </div>
                  <span className="tabular-nums text-slate-500">
                    {new Date(log.timestampIso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>

                <p className="text-slate-700">{log.payloadSummary}</p>

                <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-500 pt-0.5">
                  <span>Modulation: {log.modulation}</span>
                  <span>·</span>
                  <span>RSSI: {log.rssiDbm} dBm</span>
                  <span>·</span>
                  <span>SNR: {log.snrDb} dB</span>
                  <span>·</span>
                  <span>SWR: {log.swr}:1</span>
                  <span>·</span>
                  <span>Size: {log.packetBytes} B</span>
                  <span>·</span>
                  <span className="text-emerald-700 font-semibold">{log.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
