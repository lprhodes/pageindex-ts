'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Play, Square, CheckCircle2, AlertCircle, Clock, Loader2,
  ArrowLeft, BarChart3, Cpu, FileText, ChevronDown, ChevronUp
} from 'lucide-react';

interface ModelOption {
  id: string;
  provider: string;
  model: string;
  thinkingLevel?: string;
}

interface BenchmarkResult {
  model: string;
  document: string;
  durationMs: number;
  cost: number;
  inputTokens: number;
  outputTokens: number;
  titleMatchRate: number | null;
  pageRangeAccuracy: number | null;
  nodesExpected: number | null;
  nodesActual: number | null;
  depthExpected: number | null;
  depthActual: number | null;
  error: string | null;
}

function authHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? sessionStorage.getItem('auth-token') || '' : '';
  return { 'x-auth-token': token };
}

function pct(v: number | null): string {
  return v !== null ? `${(v * 100).toFixed(1)}%` : '—';
}

function MetricCell({ value, format = 'pct' }: { value: number | null; format?: 'pct' | 'cost' | 'time' | 'num' }) {
  if (value === null) return <span style={{ color: 'var(--text-tertiary)' }}>—</span>;
  switch (format) {
    case 'pct': {
      const color = value >= 0.9 ? 'var(--status-success)' : value >= 0.7 ? 'var(--accent-main)' : 'var(--status-error)';
      return <span style={{ color, fontWeight: 600 }}>{(value * 100).toFixed(1)}%</span>;
    }
    case 'cost': return <span>${value.toFixed(4)}</span>;
    case 'time': return <span>{(value / 1000).toFixed(1)}s</span>;
    case 'num': return <span>{value}</span>;
  }
}

export default function BenchmarksPage() {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [documents, setDocuments] = useState<string[]>([]);
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set());
  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0, current: '' });
  const [results, setResults] = useState<BenchmarkResult[]>([]);
  const [expandedModels, setExpandedModels] = useState(true);
  const [expandedDocs, setExpandedDocs] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch('/api/benchmark/config', { headers: authHeaders() })
      .then(r => r.json())
      .then(data => {
        setModels(data.models || []);
        setDocuments(data.documents || []);
      })
      .catch(() => {});
  }, []);

  function toggleModel(id: string) {
    setSelectedModels(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleDoc(name: string) {
    setSelectedDocs(prev => {
      const next = new Set(prev);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  }

  function selectAllModels() {
    setSelectedModels(new Set(models.map(m => m.id)));
  }

  function selectAllDocs() {
    setSelectedDocs(new Set(documents));
  }

  async function runBenchmark() {
    const selModels = models.filter(m => selectedModels.has(m.id));
    const selDocs = [...selectedDocs];
    if (selModels.length === 0 || selDocs.length === 0) return;

    setRunning(true);
    setResults([]);
    setProgress({ completed: 0, total: selModels.length * selDocs.length, current: 'Starting...' });

    const abort = new AbortController();
    abortRef.current = abort;

    try {
      const res = await fetch('/api/benchmark/run', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ models: selModels, documents: selDocs }),
        signal: abort.signal,
      });

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        let eventType = '';
        for (const line of lines) {
          if (line.startsWith('event: ')) {
            eventType = line.slice(7);
          } else if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              if (eventType === 'progress') {
                setProgress({
                  completed: data.completed,
                  total: data.total,
                  current: `${data.current.model} × ${data.current.document}`,
                });
              } else if (eventType === 'result') {
                setProgress({ completed: data.completed, total: data.total, current: '' });
                setResults(prev => [...prev, data.result]);
              } else if (eventType === 'complete') {
                setProgress({ completed: data.total, total: data.total, current: '' });
              }
            } catch { /* malformed SSE data */ }
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.error('Benchmark failed:', err);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  }

  function stopBenchmark() {
    abortRef.current?.abort();
  }

  // Aggregate results by model
  const modelSummary = new Map<string, { titleMatch: number[]; pageAcc: number[]; cost: number; duration: number; errors: number; count: number }>();
  for (const r of results) {
    if (!modelSummary.has(r.model)) {
      modelSummary.set(r.model, { titleMatch: [], pageAcc: [], cost: 0, duration: 0, errors: 0, count: 0 });
    }
    const s = modelSummary.get(r.model)!;
    s.count++;
    s.cost += r.cost;
    s.duration += r.durationMs;
    if (r.error) { s.errors++; }
    else {
      if (r.titleMatchRate !== null) s.titleMatch.push(r.titleMatchRate);
      if (r.pageRangeAccuracy !== null) s.pageAcc.push(r.pageRangeAccuracy);
    }
  }

  const progressPct = progress.total > 0 ? (progress.completed / progress.total) * 100 : 0;

  return (
    <div style={{ position: 'relative', zIndex: 1, maxWidth: 1100, margin: '0 auto', padding: '48px 24px 80px' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 40 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', color: 'var(--text-secondary)', textDecoration: 'none' }}>
          <ArrowLeft size={20} />
        </a>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            padding: 8, borderRadius: 10,
            backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
          }}>
            <BarChart3 size={20} color="var(--accent-main)" />
          </div>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: '-0.02em' }}>Benchmarks</h1>
            <p style={{ fontSize: 13, color: 'var(--text-tertiary)', margin: 0 }}>Compare model accuracy, speed, and cost</p>
          </div>
        </div>
      </div>

      {/* Configuration */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>

        {/* Model Selection */}
        <div style={{
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
          borderRadius: 12, overflow: 'hidden',
        }}>
          <button
            onClick={() => setExpandedModels(v => !v)}
            style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              width: '100%', padding: '14px 16px', backgroundColor: 'transparent',
              border: 'none', color: 'var(--text-primary)', cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={16} color="var(--accent-main)" />
              <span style={{ fontWeight: 600, fontSize: 14 }}>Models</span>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                {selectedModels.size}/{models.length}
              </span>
            </div>
            {expandedModels ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {expandedModels && (
            <div style={{ padding: '0 16px 14px' }}>
              <button
                onClick={selectAllModels}
                style={{
                  fontSize: 11, color: 'var(--accent-main)', background: 'none',
                  border: 'none', cursor: 'pointer', padding: '4px 0', marginBottom: 8,
                }}
              >
                Select all
              </button>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {models.map(m => (
                  <label key={m.id} style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '6px 10px', borderRadius: 6, cursor: 'pointer',
                    backgroundColor: selectedModels.has(m.id) ? 'var(--accent-light)' : 'var(--bg-elevated)',
                    border: `1px solid ${selectedModels.has(m.id) ? 'var(--accent-main)' : 'var(--border-subtle)'}`,
                    transition: 'all 0.15s',
                  }}>
                    <input
                      type="checkbox"
                      checked={selectedModels.has(m.id)}
                      onChange={() => toggleModel(m.id)}
                      style={{ accentColor: 'var(--accent-main)' }}
                    />
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{m.id}</span>
                    <span className="mono" style={{ fontSize: 10, color: 'var(--text-tertiary)', marginLeft: 'auto' }}>
                      {m.provider}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Document Selection */}
        <div style={{
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
          borderRadius: 12, overflow: 'hidden',
        }}>
          <button
            onClick={() => setExpandedDocs(v => !v)}
            style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              width: '100%', padding: '14px 16px', backgroundColor: 'transparent',
              border: 'none', color: 'var(--text-primary)', cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={16} color="var(--accent-main)" />
              <span style={{ fontWeight: 600, fontSize: 14 }}>Documents</span>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                {selectedDocs.size}/{documents.length}
              </span>
            </div>
            {expandedDocs ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {expandedDocs && (
            <div style={{ padding: '0 16px 14px' }}>
              <button
                onClick={selectAllDocs}
                style={{
                  fontSize: 11, color: 'var(--accent-main)', background: 'none',
                  border: 'none', cursor: 'pointer', padding: '4px 0', marginBottom: 8,
                }}
              >
                Select all
              </button>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {documents.map(d => (
                  <label key={d} style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '6px 10px', borderRadius: 6, cursor: 'pointer',
                    backgroundColor: selectedDocs.has(d) ? 'var(--accent-light)' : 'var(--bg-elevated)',
                    border: `1px solid ${selectedDocs.has(d) ? 'var(--accent-main)' : 'var(--border-subtle)'}`,
                    transition: 'all 0.15s',
                  }}>
                    <input
                      type="checkbox"
                      checked={selectedDocs.has(d)}
                      onChange={() => toggleDoc(d)}
                      style={{ accentColor: 'var(--accent-main)' }}
                    />
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{d}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Run Button */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 32 }}>
        <button
          onClick={running ? stopBenchmark : runBenchmark}
          disabled={!running && (selectedModels.size === 0 || selectedDocs.size === 0)}
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '12px 24px', borderRadius: 10,
            backgroundColor: running ? 'var(--status-error)' : 'var(--text-primary)',
            color: running ? '#fff' : 'var(--bg-base)',
            border: 'none', fontSize: 14, fontWeight: 600, cursor: 'pointer',
            opacity: !running && (selectedModels.size === 0 || selectedDocs.size === 0) ? 0.4 : 1,
          }}
        >
          {running ? <><Square size={16} /> Stop</> : <><Play size={16} /> Run Benchmark</>}
        </button>
        {!running && selectedModels.size > 0 && selectedDocs.size > 0 && (
          <span className="mono" style={{ fontSize: 12, color: 'var(--text-tertiary)', alignSelf: 'center' }}>
            {selectedModels.size} models × {selectedDocs.size} docs = {selectedModels.size * selectedDocs.size} runs
          </span>
        )}
      </div>

      {/* Progress Bar */}
      {(running || progress.total > 0) && (
        <div style={{ marginBottom: 32 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {running && <Loader2 size={14} color="var(--accent-main)" style={{ animation: 'spin 2s linear infinite' }} />}
              {!running && progress.completed === progress.total && progress.total > 0 && (
                <CheckCircle2 size={14} color="var(--status-success)" />
              )}
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                {running ? progress.current || 'Starting...' : progress.completed === progress.total ? 'Complete' : ''}
              </span>
            </div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
              {progress.completed}/{progress.total}
            </span>
          </div>
          <div style={{
            height: 6, borderRadius: 3, backgroundColor: 'var(--bg-elevated)',
            overflow: 'hidden',
          }}>
            <div style={{
              height: '100%', borderRadius: 3,
              backgroundColor: progress.completed === progress.total && !running ? 'var(--status-success)' : 'var(--accent-main)',
              width: `${progressPct}%`,
              transition: 'width 0.3s ease',
            }} />
          </div>
        </div>
      )}

      {/* Summary Table */}
      {modelSummary.size > 0 && (
        <div style={{
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
          borderRadius: 12, overflow: 'hidden', marginBottom: 24,
        }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-subtle)' }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Summary by Model</h2>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  {['Model', 'Titles', 'Pages', 'Cost', 'Duration', 'Runs', 'Errors'].map(h => (
                    <th key={h} style={{
                      padding: '10px 14px', textAlign: 'left', fontWeight: 600,
                      color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)',
                      whiteSpace: 'nowrap',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...modelSummary.entries()].map(([modelId, s]) => {
                  const avgTitle = s.titleMatch.length > 0 ? s.titleMatch.reduce((a, b) => a + b, 0) / s.titleMatch.length : null;
                  const avgPage = s.pageAcc.length > 0 ? s.pageAcc.reduce((a, b) => a + b, 0) / s.pageAcc.length : null;
                  return (
                    <tr key={modelId} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--text-primary)' }}>{modelId}</td>
                      <td style={{ padding: '10px 14px' }}><MetricCell value={avgTitle} /></td>
                      <td style={{ padding: '10px 14px' }}><MetricCell value={avgPage} /></td>
                      <td style={{ padding: '10px 14px' }}><MetricCell value={s.cost} format="cost" /></td>
                      <td style={{ padding: '10px 14px' }}><MetricCell value={s.duration} format="time" /></td>
                      <td style={{ padding: '10px 14px' }}>{s.count}</td>
                      <td style={{ padding: '10px 14px', color: s.errors > 0 ? 'var(--status-error)' : 'var(--text-tertiary)' }}>
                        {s.errors > 0 ? s.errors : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Results */}
      {results.length > 0 && (
        <div style={{
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
          borderRadius: 12, overflow: 'hidden',
        }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-subtle)' }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>All Results</h2>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  {['Model', 'Document', 'Titles', 'Pages', 'Nodes', 'Depth', 'Cost', 'Tokens', 'Time', 'Status'].map(h => (
                    <th key={h} style={{
                      padding: '8px 12px', textAlign: 'left', fontWeight: 600,
                      color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)',
                      whiteSpace: 'nowrap',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 500, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>{r.model}</td>
                    <td style={{ padding: '8px 12px', color: 'var(--text-secondary)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.document}</td>
                    <td style={{ padding: '8px 12px' }}><MetricCell value={r.titleMatchRate} /></td>
                    <td style={{ padding: '8px 12px' }}><MetricCell value={r.pageRangeAccuracy} /></td>
                    <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>
                      {r.nodesActual !== null ? `${r.nodesActual}/${r.nodesExpected}` : '—'}
                    </td>
                    <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>
                      {r.depthActual !== null ? `${r.depthActual}/${r.depthExpected}` : '—'}
                    </td>
                    <td style={{ padding: '8px 12px' }}><MetricCell value={r.cost} format="cost" /></td>
                    <td style={{ padding: '8px 12px', color: 'var(--text-tertiary)' }}>
                      {r.inputTokens > 0 ? `${(r.inputTokens / 1000).toFixed(0)}k↑ ${(r.outputTokens / 1000).toFixed(0)}k↓` : '—'}
                    </td>
                    <td style={{ padding: '8px 12px' }}><MetricCell value={r.durationMs} format="time" /></td>
                    <td style={{ padding: '8px 12px' }}>
                      {r.error ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--status-error)' }}>
                          <AlertCircle size={12} /> Error
                        </span>
                      ) : (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--status-success)' }}>
                          <CheckCircle2 size={12} /> OK
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
