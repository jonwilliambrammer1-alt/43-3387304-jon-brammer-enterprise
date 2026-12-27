import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Activity, AlertTriangle, Pause, Play } from 'lucide-react';
import {
  EnclaveTelemetryOperation,
  EnclaveTelemetrySample,
  TelemetryOperationalMode,
} from '../types';

interface SignalTelemetryChartProps {
  samples: EnclaveTelemetrySample[];
  isPaused: boolean;
  isPolling: boolean;
  operationalMode?: TelemetryOperationalMode;
  error: string | null;
  onTogglePause: () => void;
}

const OP_LABELS: Record<EnclaveTelemetryOperation, string> = {
  poll: 'Enclave Poll',
  seal: 'PQC Dispatch Seal',
  validate: 'Enclave Validation',
  reseal: 'Active Key Re-Seal',
  rotate: 'Key Epoch Rotation',
  report: 'Signed Report Audit',
  'badge-report': 'Signed Badge Package',
  backup: 'Daily Backup Snapshot',
  broadcast: 'Broadcast Seal',
  'stress-test': 'PQC Stress Test',
};

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes).toLocaleString()} B`;
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function formatAxisBytes(bytes: number): string {
  if (bytes >= 1024) {
    const kb = bytes / 1024;
    return kb >= 10 ? `${kb.toFixed(0)} KB` : `${kb.toFixed(1)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

function getPointColor(sample: EnclaveTelemetrySample): string {
  if (!sample.valid) return '#DC2626';
  if (sample.operation === 'rotate') return '#D97706';
  if (sample.operation === 'seal' || sample.operation === 'reseal' || sample.operation === 'validate') {
    return '#1D4ED8';
  }
  return '#059669';
}

export const SignalTelemetryChart: React.FC<SignalTelemetryChartProps> = ({
  samples,
  isPaused,
  isPolling,
  operationalMode = 'non-simulation',
  error,
  onTogglePause,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(760);
  const [hovered, setHovered] = useState<{
    sample: EnclaveTelemetrySample;
    x: number;
    yBytes: number;
    yMs: number;
  } | null>(null);

  const chartHeight = 252;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(320, Math.floor(el.clientWidth));
      setChartWidth(next);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const stats = useMemo(() => {
    if (samples.length === 0) {
      return {
        latest: null as EnclaveTelemetrySample | null,
        peakBytes: 0,
        avgLatencyMs: 0,
      };
    }
    const latest = samples[samples.length - 1];
    const peakBytes = samples.reduce((m, s) => Math.max(m, s.packetBytes), 0);
    const avgLatencyMs =
      samples.reduce((sum, s) => sum + s.enclaveLatencyMs, 0) / samples.length;
    return {
      latest,
      peakBytes,
      avgLatencyMs,
    };
  }, [samples]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    setHovered((prev) => (prev ? null : prev));

    if (samples.length === 0) {
      return;
    }

    const margin = { top: 18, right: 56, bottom: 28, left: 60 };
    const innerWidth = Math.max(180, chartWidth - margin.left - margin.right);
    const innerHeight = Math.max(120, chartHeight - margin.top - margin.bottom);

    const defs = svg.append('defs');
    const areaGradient = defs
      .append('linearGradient')
      .attr('id', 'pqc-throughput-gradient')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    areaGradient
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', '#1D4ED8')
      .attr('stop-opacity', 0.16);
    areaGradient
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', '#1D4ED8')
      .attr('stop-opacity', 0.01);

    const root = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const timeExtent = d3.extent(samples, (d) => new Date(d.timestampMs)) as [Date, Date];
    let minDate = timeExtent[0];
    let maxDate = timeExtent[1];
    if (minDate.getTime() === maxDate.getTime()) {
      minDate = new Date(minDate.getTime() - 12000);
      maxDate = new Date(maxDate.getTime() + 12000);
    }

    const xScale = d3.scaleTime().domain([minDate, maxDate]).range([0, innerWidth]);

    const maxBytes = Math.max(1024, (d3.max(samples, (d) => d.packetBytes) ?? 1024) * 1.18);
    const yBytesScale = d3.scaleLinear().domain([0, maxBytes]).nice(4).range([innerHeight, 0]);

    const maxLatency = Math.max(5, (d3.max(samples, (d) => d.enclaveLatencyMs) ?? 5) * 1.25);
    const yLatencyScale = d3.scaleLinear().domain([0, maxLatency]).nice(4).range([innerHeight, 0]);

    // Subtle horizontal gridlines anchored to left axis
    root
      .append('g')
      .attr('class', 'telemetry-grid')
      .call(
        d3
          .axisLeft(yBytesScale)
          .ticks(4)
          .tickSize(-innerWidth)
          .tickFormat(() => '')
      )
      .call((g) => g.select('.domain').remove())
      .call((g) =>
        g
          .selectAll('line')
          .attr('stroke', '#E2E8F0')
          .attr('stroke-dasharray', '2,3')
          .attr('stroke-opacity', 0.85)
      );

    // X Axis
    const tickCount = chartWidth < 520 ? 4 : 6;
    const xAxis = d3
      .axisBottom<Date>(xScale)
      .ticks(tickCount)
      .tickFormat(d3.timeFormat('%H:%M:%S'));

    root
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis)
      .call((g) => g.select('.domain').attr('stroke', '#CBD5E1'))
      .call((g) => g.selectAll('.tick line').attr('stroke', '#CBD5E1'))
      .call((g) =>
        g
          .selectAll('.tick text')
          .attr('fill', '#64748B')
          .style('font-family', 'var(--font-mono)')
          .style('font-size', '10px')
      );

    // Left Y Axis: Quantum Packet Throughput (Bytes/KB)
    const yLeftAxis = d3
      .axisLeft<number>(yBytesScale)
      .ticks(4)
      .tickFormat((v) => formatAxisBytes(Number(v)));

    root
      .append('g')
      .call(yLeftAxis)
      .call((g) => g.select('.domain').remove())
      .call((g) => g.selectAll('.tick line').remove())
      .call((g) =>
        g
          .selectAll('.tick text')
          .attr('fill', '#1D4ED8')
          .style('font-family', 'var(--font-mono)')
          .style('font-size', '10px')
      );

    // Right Y Axis: Enclave Latency (ms)
    const yRightAxis = d3
      .axisRight<number>(yLatencyScale)
      .ticks(4)
      .tickFormat((v) => `${Number(v).toFixed(Number(v) < 10 ? 1 : 0)}ms`);

    root
      .append('g')
      .attr('transform', `translate(${innerWidth},0)`)
      .call(yRightAxis)
      .call((g) => g.select('.domain').remove())
      .call((g) => g.selectAll('.tick line').remove())
      .call((g) =>
        g
          .selectAll('.tick text')
          .attr('fill', '#059669')
          .style('font-family', 'var(--font-mono)')
          .style('font-size', '10px')
      );

    // Throughput Area + Line
    const throughputArea = d3
      .area<EnclaveTelemetrySample>()
      .x((d) => xScale(new Date(d.timestampMs)))
      .y0(innerHeight)
      .y1((d) => yBytesScale(d.packetBytes))
      .curve(d3.curveMonotoneX);

    const throughputLine = d3
      .line<EnclaveTelemetrySample>()
      .x((d) => xScale(new Date(d.timestampMs)))
      .y((d) => yBytesScale(d.packetBytes))
      .curve(d3.curveMonotoneX);

    root
      .append('path')
      .datum(samples)
      .attr('fill', 'url(#pqc-throughput-gradient)')
      .attr('d', throughputArea);

    root
      .append('path')
      .datum(samples)
      .attr('fill', 'none')
      .attr('stroke', '#1D4ED8')
      .attr('stroke-width', 2)
      .attr('d', throughputLine);

    // Enclave Latency Line
    const latencyLine = d3
      .line<EnclaveTelemetrySample>()
      .x((d) => xScale(new Date(d.timestampMs)))
      .y((d) => yLatencyScale(d.enclaveLatencyMs))
      .curve(d3.curveMonotoneX);

    root
      .append('path')
      .datum(samples)
      .attr('fill', 'none')
      .attr('stroke', '#059669')
      .attr('stroke-width', 2)
      .attr('d', latencyLine);

    // Distinct markers on latency points (and highlight non-poll crypto operations)
    root
      .selectAll('.latency-dot')
      .data(samples)
      .enter()
      .append('circle')
      .attr('class', 'latency-dot')
      .attr('cx', (d) => xScale(new Date(d.timestampMs)))
      .attr('cy', (d) => yLatencyScale(d.enclaveLatencyMs))
      .attr('r', (d) => (d.operation === 'poll' ? 2.5 : 4))
      .attr('fill', (d) => getPointColor(d))
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 1.5);

    // Crosshair group (updated on hover)
    const crosshair = root.append('g').style('display', 'none');
    const crosshairLine = crosshair
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', '#94A3B8')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '3,3');

    const focusBytesDot = crosshair
      .append('circle')
      .attr('r', 4.5)
      .attr('fill', '#1D4ED8')
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 1.5);

    const focusMsDot = crosshair
      .append('circle')
      .attr('r', 4.5)
      .attr('fill', '#059669')
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 1.5);

    const bisectTime = d3.bisector<EnclaveTelemetrySample, number>((d) => d.timestampMs).center;

    root
      .append('rect')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove pointermove', function (event) {
        const [mx] = d3.pointer(event, this);
        const hoveredDate = xScale.invert(mx).getTime();
        const idx = bisectTime(samples, hoveredDate);
        const sample = samples[Math.max(0, Math.min(samples.length - 1, idx))];
        if (!sample) return;

        const px = xScale(new Date(sample.timestampMs));
        const pyBytes = yBytesScale(sample.packetBytes);
        const pyMs = yLatencyScale(sample.enclaveLatencyMs);

        crosshair.style('display', null);
        crosshairLine.attr('x1', px).attr('x2', px);
        focusBytesDot.attr('cx', px).attr('cy', pyBytes);
        focusMsDot.attr('cx', px).attr('cy', pyMs);

        setHovered({
          sample,
          x: margin.left + px,
          yBytes: margin.top + pyBytes,
          yMs: margin.top + pyMs,
        });
      })
      .on('mouseleave pointerleave', () => {
        crosshair.style('display', 'none');
        setHovered(null);
      });
  }, [samples, chartWidth]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold text-slate-900">
            <Activity className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span>Signal Traffic &amp; Enclave Telemetry</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-normal text-slate-600">
              {operationalMode === 'inactive' ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
                  <span>Modes Inactive (Standby)</span>
                </>
              ) : isPaused ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
                  <span>Stream Paused</span>
                </>
              ) : operationalMode === 'simulation' ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>Simulation Active (2.5s)</span>
                </>
              ) : (
                <>
                  <span
                    className={`h-2 w-2 rounded-full bg-emerald-500 ${
                      isPolling ? 'animate-pulse' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span>Live Polling (3s)</span>
                </>
              )}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Dual-axis D3 monitor tracking live server enclave polling alongside sealed quantum payload bytes and cryptographic validation latency.
          </p>
        </div>

        <button
          type="button"
          onClick={onTogglePause}
          aria-pressed={isPaused}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {isPaused ? (
            <>
              <Play className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Resume Stream</span>
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
              <span>Pause Stream</span>
            </>
          )}
        </button>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
          <div className="text-[11px] font-medium text-slate-500">Latest Packet Throughput</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-blue-700">
            {stats.latest ? formatBytesCompact(stats.latest.packetBytes) : '—'}
          </div>
          <div className="truncate font-mono text-[10px] text-slate-500">
            {stats.latest
              ? `${OP_LABELS[stats.latest.operation]}${stats.latest.mode === 'simulation' ? ' (Simulation)' : ''}`
              : 'Awaiting first sample'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
          <div className="text-[11px] font-medium text-slate-500">Enclave Compute Latency</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-emerald-700">
            {stats.latest ? `${stats.latest.enclaveLatencyMs.toFixed(2)} ms` : '—'}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-500">
            {stats.latest?.clientRttMs !== undefined
              ? `HTTP RTT: ${stats.latest.clientRttMs.toFixed(1)} ms`
              : `Avg: ${stats.avgLatencyMs.toFixed(2)} ms`}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
          <div className="text-[11px] font-medium text-slate-500">Peak Window Payload</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
            {stats.peakBytes > 0 ? formatBytesCompact(stats.peakBytes) : '—'}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-500">
            {stats.latest ? `Epoch #${stats.latest.keyEpoch}` : 'Epoch pending'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
          <div className="text-[11px] font-medium text-slate-500">Rolling Buffer</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
            {samples.length} / 40
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-500">
            Mean Latency: {samples.length > 0 ? `${stats.avgLatencyMs.toFixed(2)} ms` : '—'}
          </div>
        </div>
      </div>

      {/* Synchronized Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-blue-700" aria-hidden="true" />
            <span>Left Axis: Quantum Packet Throughput (Bytes)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 bg-emerald-600" aria-hidden="true" />
            <span>Right Axis: Enclave Validation Latency (ms)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-600" aria-hidden="true" />
            <span>Key Rotation Event</span>
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          Hover chart points to inspect sample details
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Responsive D3 Chart Canvas */}
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden rounded-lg border border-slate-200 bg-white"
      >
        {samples.length === 0 ? (
          <div className="flex h-[252px] flex-col items-center justify-center gap-2 px-4 text-center">
            <Activity className="h-5 w-5 text-slate-400" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-700">
              {operationalMode === 'inactive'
                ? 'Both Simulation and Non-Simulation modes are inactive.'
                : isPaused
                ? 'Telemetry stream is paused with no buffered events yet.'
                : operationalMode === 'simulation'
                ? 'Running in-browser diagnostic simulation tick...'
                : 'Connecting to server enclave telemetry stream...'}
            </p>
            <p className="text-[11px] text-slate-500">
              {operationalMode === 'inactive'
                ? 'Activate Non-Simulation for live server polling or Simulation for isolated diagnostic telemetry.'
                : 'Live status polls and cryptographic operations will stream here automatically.'}
            </p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            width={chartWidth}
            height={chartHeight}
            role="img"
            aria-label="Dual-axis D3 chart showing quantum packet throughput in bytes and enclave validation latency in milliseconds"
            className="block w-full select-none"
          />
        )}

        {hovered && (
          <div
            style={{
              left: hovered.x > chartWidth * 0.58 ? undefined : Math.min(chartWidth - 230, hovered.x + 12),
              right: hovered.x > chartWidth * 0.58 ? Math.max(12, chartWidth - hovered.x + 12) : undefined,
              top: 12,
            }}
            className="pointer-events-none absolute z-10 w-56 rounded-lg border border-slate-200 bg-white/95 p-2.5 text-[11px] shadow-sm backdrop-blur-xs"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
              <span className="font-semibold text-slate-900">
                {OP_LABELS[hovered.sample.operation]}
                {hovered.sample.mode === 'simulation' ? ' (Simulation)' : ''}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-slate-500">
                {new Date(hovered.sample.timestampMs).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </div>
            <div className="mt-1.5 space-y-0.5 font-mono text-[10px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500">Packet Size:</span>
                <span className="font-semibold text-blue-700">
                  {formatBytesCompact(hovered.sample.packetBytes)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Enclave Latency:</span>
                <span className="font-semibold text-emerald-700">
                  {hovered.sample.enclaveLatencyMs.toFixed(2)} ms
                </span>
              </div>
              {hovered.sample.clientRttMs !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">HTTP RTT:</span>
                  <span className="text-slate-800">{hovered.sample.clientRttMs.toFixed(1)} ms</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Key Epoch:</span>
                <span className="text-slate-800">
                  #{hovered.sample.keyEpoch} · {hovered.sample.valid ? 'Verified' : 'Failed'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
