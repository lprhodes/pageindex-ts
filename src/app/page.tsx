'use client';

import { useState, useEffect, useCallback } from 'react';
import { upload } from '@vercel/blob/client';
import {
  Search, FileText, UploadCloud, Trash2, Download,
  CheckCircle2, AlertCircle, Clock, Loader2, FileArchive,
  BookOpen, Sparkles, ChevronDown, ChevronUp, FileSearch, BarChart3
} from 'lucide-react';

interface Document {
  _id: string;
  filename: string;
  blobUrl?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: string;
  updatedAt: string;
  error?: string;
  attempts?: number;
  result?: {
    usage?: {
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number;
    };
  };
}

interface SearchResult {
  doc_id: string;
  doc_name: string;
  filename: string;
  blobUrl?: string;
  node_id: string;
  title: string;
  summary?: string;
  text?: string;
  start_index: number;
  end_index: number;
  score: number;
  relevance: string;
}

const STATUS_CONFIG: Record<string, { icon: React.ReactNode; color: string; bg: string; label: string }> = {
  pending:    { icon: <Clock size={14} />, color: 'var(--status-pending)', bg: 'rgba(251, 191, 36, 0.1)', label: 'Pending' },
  processing: { icon: <Loader2 size={14} className="animate-spin" style={{ animation: 'spin 2s linear infinite' }} />, color: 'var(--status-processing)', bg: 'rgba(96, 165, 250, 0.1)', label: 'Processing' },
  completed:  { icon: <CheckCircle2 size={14} />, color: 'var(--status-success)', bg: 'rgba(52, 211, 153, 0.1)', label: 'Completed' },
  failed:     { icon: <AlertCircle size={14} />, color: 'var(--status-error)', bg: 'rgba(239, 68, 68, 0.1)', label: 'Failed' },
};

function ScoreBadge({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const isHigh = score >= 0.85;
  const isMed = score >= 0.7;
  const color = isHigh ? 'var(--status-success)' : isMed ? 'var(--accent-main)' : 'var(--text-tertiary)';
  const bg = isHigh ? 'rgba(52, 211, 153, 0.15)' : isMed ? 'rgba(232, 169, 104, 0.15)' : 'rgba(113, 113, 122, 0.15)';
  
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      padding: '4px 8px',
      borderRadius: '20px',
      backgroundColor: bg,
      border: `1px solid ${color}40`,
    }}>
      <div style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: color }} />
      <span className="mono" style={{ fontSize: 11, fontWeight: 600, color }}>
        {pct}% Match
      </span>
    </div>
  );
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = typeof window !== 'undefined' ? sessionStorage.getItem('auth-token') || '' : '';
  return { 'x-auth-token': token, ...extra };
}

export default function Home() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searchError, setSearchError] = useState('');
  const [expandedResults, setExpandedResults] = useState<Set<string>>(new Set());
  const [expandedSummaries, setExpandedSummaries] = useState<Set<string>>(new Set());
  const [searchMeta, setSearchMeta] = useState<{
    durationMs: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number; passes?: number;
  } | null>(null);

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await fetch('/api/documents', { headers: authHeaders() });
      const data = await res.json();
      setDocuments(data.documents || []);
    } catch { /* silently fail on poll */ }
  }, []);

  useEffect(() => {
    fetchDocuments();
    const interval = setInterval(fetchDocuments, 5000);
    return () => clearInterval(interval);
  }, [fetchDocuments]);

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      await upload(file.name, file, {
        access: 'public',
        handleUploadUrl: '/api/upload',
        clientPayload: sessionStorage.getItem('auth-token') || '',
      });
      await fetchDocuments();
    } catch (err) { alert(err instanceof Error ? err.message : 'Upload failed'); }
    finally { setUploading(false); }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault(); setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleUpload(file);
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleUpload(file);
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true); setSearchError(''); setResults(null); setSearchMeta(null);
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ query: query.trim() }),
      });
      const data = await res.json();
      if (!res.ok) { setSearchError(data.error || 'Search failed'); return; }
      setResults(data.results || []);
      setSearchMeta(data.meta || null);
      setExpandedResults(new Set());
      setExpandedSummaries(new Set());
    } catch { setSearchError('Search failed'); }
    finally { setSearching(false); }
  }

  async function handleDelete(doc: Document) {
    if (!confirm(`Delete ${doc.filename}?`)) return;
    try {
      const res = await fetch(`/api/documents/${doc._id}`, { method: 'DELETE', headers: authHeaders() });
      if (res.ok) fetchDocuments();
      else alert('Delete failed');
    } catch { alert('Delete failed'); }
  }

  const hasCompletedDocs = documents.some((d) => d.status === 'completed');

  return (
    <div style={{ position: 'relative', zIndex: 1, maxWidth: 900, margin: '0 auto', padding: '64px 24px 100px' }}>

      {/* Header */}
      <header style={{ marginBottom: 56, textAlign: 'center' }}>
        <div style={{ 
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 48, height: 48, borderRadius: 16, 
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
          boxShadow: '0 8px 32px var(--accent-light)',
          marginBottom: 20
        }}>
          <BookOpen color="var(--accent-main)" size={24} />
        </div>
        <h1 style={{ 
          fontSize: 36, fontWeight: 700, margin: '0 0 12px', 
          letterSpacing: '-0.03em', color: 'var(--text-primary)'
        }}>
          Diolog PageIndex
        </h1>
        <p style={{ 
          color: 'var(--text-secondary)', fontSize: 16, margin: 0, 
          maxWidth: 400, marginInline: 'auto', lineHeight: 1.5
        }}>
          Search across your documents instantly using vectorless, reasoning-based AI.
        </p>
        <a href="/benchmarks" style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          marginTop: 16, fontSize: 13, color: 'var(--text-tertiary)',
          textDecoration: 'none', padding: '6px 12px', borderRadius: 6,
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
        }}>
          <BarChart3 size={14} /> Benchmarks
        </a>
      </header>

      {/* Search */}
      {hasCompletedDocs && (
        <div style={{ marginBottom: 56, position: 'relative', zIndex: 10 }}>
          <form onSubmit={handleSearch} className="glass-panel" style={{
            display: 'flex', alignItems: 'center', gap: 12, 
            borderRadius: 20, padding: '8px 8px 8px 24px',
            boxShadow: '0 12px 40px rgba(0,0,0,0.4)',
            border: '1px solid var(--border-hover)',
            transition: 'border-color 0.2s, box-shadow 0.2s',
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'var(--accent-main)';
            e.currentTarget.style.boxShadow = '0 12px 40px var(--accent-light)';
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'var(--border-hover)';
            e.currentTarget.style.boxShadow = '0 12px 40px rgba(0,0,0,0.4)';
          }}>
            <Search size={22} color="var(--text-tertiary)" style={{ flexShrink: 0 }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask a specific question..."
              style={{
                flex: 1, padding: '12px 0',
                backgroundColor: 'transparent', border: 'none',
                color: 'var(--text-primary)', fontSize: 16, outline: 'none',
              }}
            />
            <button
              type="submit"
              disabled={searching || !query.trim()}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '12px 24px', borderRadius: 12,
                backgroundColor: searching ? 'var(--bg-elevated)' : 'var(--text-primary)',
                color: searching ? 'var(--text-secondary)' : 'var(--bg-base)',
                border: 'none', fontSize: 14, fontWeight: 600,
                cursor: searching ? 'not-allowed' : 'pointer',
              }}
            >
              {searching ? (
                <>
                  <Loader2 size={18} style={{ animation: 'spin 2s linear infinite' }} />
                  <span>Reasoning...</span>
                </>
              ) : (
                <>
                  <Sparkles size={18} />
                  <span>Search</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* Search Results */}
      {searchError && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '16px 20px', marginBottom: 32, borderRadius: 12,
          backgroundColor: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)',
          color: 'var(--status-error)', fontSize: 14, fontWeight: 500,
        }}>
          <AlertCircle size={18} />
          {searchError}
        </div>
      )}

      {results !== null && (
        <section style={{ marginBottom: 64 }}>
          <div style={{ 
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', 
            marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--border-subtle)' 
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ padding: 8, backgroundColor: 'var(--bg-surface)', borderRadius: 8 }}>
                <FileSearch size={18} color="var(--accent-main)" />
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Results</h2>
              <span style={{ 
                padding: '2px 10px', backgroundColor: 'var(--bg-elevated)', 
                borderRadius: 12, fontSize: 13, color: 'var(--text-secondary)', fontWeight: 500 
              }}>
                {results.length} found
              </span>
            </div>
            
            {searchMeta && (
              <div className="mono" style={{ 
                display: 'flex', alignItems: 'center', gap: 16, 
                fontSize: 12, color: 'var(--text-tertiary)',
                backgroundColor: 'var(--bg-surface)', padding: '8px 16px', borderRadius: 8,
              }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Clock size={12} />
                  {(searchMeta.durationMs / 1000).toFixed(1)}s
                </span>
                {searchMeta.passes && searchMeta.passes > 1 && (
                  <span style={{ padding: '0 8px', borderLeft: '1px solid var(--border-subtle)', borderRight: '1px solid var(--border-subtle)' }}>
                    {searchMeta.passes} passes
                  </span>
                )}
                <span title="Tokens (Input ↓ Output)">
                  {searchMeta.inputTokens.toLocaleString()}&#8593; {searchMeta.outputTokens.toLocaleString()}&#8595;
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  ${searchMeta.estimatedCostUsd.toFixed(4)}
                </span>
              </div>
            )}
          </div>

          {results.length === 0 ? (
            <div style={{ 
              textAlign: 'center', padding: '64px 0', 
              backgroundColor: 'var(--bg-surface)', borderRadius: 16, border: '1px dashed var(--border-subtle)' 
            }}>
              <FileSearch size={32} color="var(--border-hover)" style={{ margin: '0 auto 16px' }} />
              <p style={{ color: 'var(--text-secondary)', fontSize: 16, margin: 0, fontWeight: 500 }}>No relevant information found.</p>
              <p style={{ color: 'var(--text-tertiary)', fontSize: 14, margin: '8px 0 0' }}>Try rephrasing your question or checking other documents.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {results.map((r, i) => {
                const key = `${r.doc_id}-${r.node_id}-${i}`;
                const showChunk = expandedResults.has(key);
                return (
                  <div
                    key={key}
                    className="result-card fade-up"
                    style={{
                      padding: 24, borderRadius: 16,
                      animationDelay: `${i * 80}ms`,
                    }}
                  >
                    {/* Header: Score & Location */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                      <ScoreBadge score={r.score} />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {r.blobUrl ? (
                          <a href={r.blobUrl} download={r.filename} title="Download Source Document"
                            style={{ 
                              display: 'flex', alignItems: 'center', gap: 6,
                              fontSize: 13, color: 'var(--accent-main)', textDecoration: 'none',
                              backgroundColor: 'var(--accent-light)', padding: '4px 10px', borderRadius: 6
                            }}
                          >
                            <Download size={14} />
                            {r.filename}
                          </a>
                        ) : (
                          <div style={{ 
                            display: 'flex', alignItems: 'center', gap: 6,
                            fontSize: 13, color: 'var(--text-secondary)',
                            backgroundColor: 'var(--bg-elevated)', padding: '4px 10px', borderRadius: 6
                          }}>
                            <FileText size={14} />
                            {r.filename}
                          </div>
                        )}
                        <span className="mono" style={{ fontSize: 12, color: 'var(--text-tertiary)', backgroundColor: 'var(--bg-elevated)', padding: '4px 8px', borderRadius: 6 }}>
                          pp.{r.start_index}–{r.end_index}
                        </span>
                      </div>
                    </div>

                    <h3 style={{ fontSize: 18, fontWeight: 600, margin: '0 0 16px', lineHeight: 1.4, color: 'var(--text-primary)' }}>
                      {r.title}
                    </h3>

                    {/* AI Reasoning */}
                    <div style={{
                      padding: '16px', marginBottom: 20, borderRadius: 12,
                      backgroundColor: 'var(--bg-elevated)',
                      borderLeft: '3px solid var(--accent-main)',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                        <Sparkles size={14} color="var(--accent-main)" />
                        <span className="mono" style={{
                          fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)',
                          textTransform: 'uppercase', letterSpacing: '0.05em',
                        }}>
                          AI Reasoning
                        </span>
                      </div>
                      <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.6 }}>
                        {r.relevance}
                      </p>
                    </div>

                    {/* Content Section */}
                    {(r.summary || r.text) && (
                      <div>
                        {r.text && r.summary && (
                          <div className="segmented-control" style={{ marginBottom: 16 }}>
                            <button
                              onClick={() => setExpandedResults((prev) => { const next = new Set(prev); next.delete(key); return next; })}
                              className={`segmented-btn ${!showChunk ? 'active' : ''}`}
                            >
                              Summary
                            </button>
                            <button
                              onClick={() => setExpandedResults((prev) => { const next = new Set(prev); next.add(key); return next; })}
                              className={`segmented-btn ${showChunk ? 'active' : ''}`}
                            >
                              Source Text
                            </button>
                          </div>
                        )}
                        
                        <div style={{ 
                          backgroundColor: showChunk ? '#050508' : 'transparent',
                          borderRadius: 8, border: showChunk ? '1px solid var(--border-subtle)' : 'none',
                          padding: showChunk ? 16 : 0
                        }}>
                          {showChunk && r.text ? (
                            <pre className="mono" style={{
                              margin: 0, fontSize: 13, color: 'var(--text-secondary)',
                              lineHeight: 1.6, whiteSpace: 'pre-wrap',
                              wordBreak: 'break-word', maxHeight: 400, overflowY: 'auto',
                            }}>
                              {r.text}
                            </pre>
                          ) : r.summary ? (() => {
                            const words = r.summary.split(/\s+/);
                            const isLong = words.length > 150;
                            const summaryExpanded = expandedSummaries.has(key);
                            const displayText = isLong && !summaryExpanded
                              ? words.slice(0, 150).join(' ') + '...'
                              : r.summary;
                            return (
                              <div style={{ position: 'relative' }}>
                                <p style={{ fontSize: 15, color: 'var(--text-primary)', margin: 0, lineHeight: 1.6 }}>
                                  {displayText}
                                </p>
                                {isLong && (
                                  <button
                                    onClick={() => setExpandedSummaries((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(key)) next.delete(key); else next.add(key);
                                      return next;
                                    })}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: 4,
                                      marginTop: 12, padding: '6px 12px', background: 'var(--bg-elevated)', 
                                      border: '1px solid var(--border-subtle)', borderRadius: 6,
                                      color: 'var(--text-primary)', fontSize: 13, fontWeight: 500, cursor: 'pointer',
                                    }}
                                  >
                                    {summaryExpanded ? (
                                      <><ChevronUp size={16} /> Show less</>
                                    ) : (
                                      <><ChevronDown size={16} /> Read more</>
                                    )}
                                  </button>
                                )}
                              </div>
                            );
                          })() : null}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Main Container for Library */}
      <div style={{ 
        display: 'grid', gridTemplateColumns: '1fr', gap: 24,
        alignItems: 'start'
      }}>
        {/* Document List Section */}
        <section style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 16, padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ padding: 8, backgroundColor: 'var(--bg-elevated)', borderRadius: 8 }}>
                <FileArchive size={18} color="var(--text-primary)" />
              </div>
              <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Library</h2>
              <span style={{ 
                padding: '2px 10px', backgroundColor: 'var(--bg-elevated)', 
                borderRadius: 12, fontSize: 13, color: 'var(--text-secondary)', fontWeight: 500 
              }}>
                {documents.length} docs
              </span>
            </div>
          </div>

          {/* Upload Dropzone inside Library */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => document.getElementById('file-input')?.click()}
            style={{
              border: `2px dashed ${dragOver ? 'var(--accent-main)' : 'var(--border-subtle)'}`,
              borderRadius: 12, padding: '32px 24px', textAlign: 'center',
              backgroundColor: dragOver ? 'var(--accent-light)' : 'var(--bg-elevated)',
              transition: 'all 0.2s ease', cursor: 'pointer',
              marginBottom: 24
            }}
          >
            <input id="file-input" type="file" accept=".pdf,.md,.markdown" onChange={handleFileInput} style={{ display: 'none' }} />
            {uploading ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <Loader2 size={32} color="var(--accent-main)" style={{ animation: 'spin 2s linear infinite' }} />
                <p style={{ color: 'var(--accent-main)', margin: 0, fontSize: 15, fontWeight: 500 }}>
                  Uploading & processing...
                </p>
              </div>
            ) : (
              <>
                <div style={{ 
                  width: 48, height: 48, borderRadius: 24, backgroundColor: 'var(--bg-surface)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  margin: '0 auto 16px', border: '1px solid var(--border-subtle)'
                }}>
                  <UploadCloud size={24} color="var(--text-secondary)" />
                </div>
                <p style={{ fontSize: 15, fontWeight: 500, margin: '0 0 8px', color: 'var(--text-primary)' }}>
                  Click to upload or drag and drop
                </p>
                <p style={{ color: 'var(--text-tertiary)', fontSize: 13, margin: 0 }}>
                  Supports PDF and Markdown files
                </p>
              </>
            )}
          </div>

          {/* Document Table */}
          {documents.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {documents.map((doc) => {
                const status = STATUS_CONFIG[doc.status] || STATUS_CONFIG.pending;
                return (
                  <div
                    key={doc._id}
                    className="result-card"
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '16px', backgroundColor: 'var(--bg-elevated)',
                      borderRadius: 12, border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1, paddingRight: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
                        <span style={{ fontWeight: 500, fontSize: 15, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {doc.filename}
                        </span>
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: 4,
                          fontSize: 11, fontWeight: 600, padding: '4px 8px',
                          borderRadius: 6, color: status.color, backgroundColor: status.bg,
                          letterSpacing: '0.02em',
                        }}>
                          {status.icon}
                          {status.label}
                        </div>
                      </div>
                      
                      <div className="mono" style={{ color: 'var(--text-tertiary)', fontSize: 12, display: 'flex', gap: 16, alignItems: 'center' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Clock size={12} />
                          {new Date(doc.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        {doc.result?.usage && (
                          <>
                            <span title="Tokens (Input ↓ Output)">
                              {doc.result.usage.inputTokens.toLocaleString()}&#8593; {doc.result.usage.outputTokens.toLocaleString()}&#8595;
                            </span>
                            <span>${doc.result.usage.estimatedCostUsd.toFixed(4)}</span>
                          </>
                        )}
                        {doc.error && <span style={{ color: 'var(--status-error)', display: 'flex', alignItems: 'center', gap: 4 }}><AlertCircle size={12}/> {doc.error}</span>}
                      </div>
                    </div>
                    
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {doc.blobUrl && (
                        <a href={doc.blobUrl} download={doc.filename} onClick={(e) => e.stopPropagation()}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            width: 32, height: 32, borderRadius: 8,
                            color: 'var(--text-secondary)', backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)', transition: 'all 0.2s',
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--text-primary)'; e.currentTarget.style.borderColor = 'var(--text-secondary)'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.borderColor = 'var(--border-subtle)'; }}
                          title="Download"
                        >
                          <Download size={16} />
                        </a>
                      )}
                      <button
                        onClick={() => handleDelete(doc)}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          width: 32, height: 32, borderRadius: 8, background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)', cursor: 'pointer',
                          color: 'var(--text-secondary)', transition: 'all 0.2s'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color = 'var(--status-error)';
                          e.currentTarget.style.borderColor = 'var(--status-error)';
                          e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = 'var(--text-secondary)';
                          e.currentTarget.style.borderColor = 'var(--border-subtle)';
                          e.currentTarget.style.backgroundColor = 'var(--bg-surface)';
                        }}
                        title="Delete"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
