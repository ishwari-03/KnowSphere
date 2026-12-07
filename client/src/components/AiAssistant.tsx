import React, { useState, useRef, useEffect } from 'react';
import { api } from '../lib/api';
import {
  Sparkles, Send, User, AlertCircle, CheckCircle,
  BookOpen, ChevronDown, ChevronUp, Loader2, Info,
  FileText, Search, History, Plus,
} from 'lucide-react';


interface Source {
  documentId: string;
  documentTitle: string;
  category?: string;
  pageNumber?: number | null;
  startPage?: number | null;
  endPage?: number | null;
  chunkIndex: number;
  similarity: number;
  excerpt: string;
}

interface AiAnswer {
  answer: string;
  hasSufficientEvidence: boolean;
  sources: Source[];
  confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT';
  provider: string;
}

interface AiAskResponse extends AiAnswer {
  conversationId: string;
}

interface StoredConversation {
  id: string;
  title: string;
  updatedAt: string;
  turnCount: number;
}

interface StoredChatTurn {
  id: string;
  question: string;
  answer: string;
  confidence: AiAnswer['confidence'];
  hasSufficientEvidence: boolean;
  provider: string;
  sources: Source[];
  createdAt: string;
}

interface StoredConversationDetail {
  id: string;
  turns: StoredChatTurn[];
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  answer?: AiAnswer;
  loading?: boolean;
  error?: string;
  timestamp: Date;
}

const welcomeMessage: Message = {
  id: 'welcome',
  role: 'assistant',
  text: "Hello! I'm KnowSphere AI. Ask me anything about your organization's documents, policies, procedures, technical specs, and more. I'll search your knowledge base and provide grounded answers with source citations.",
  timestamp: new Date(),
};

function messagesFromTurns(turns: StoredChatTurn[]): Message[] {
  const messages: Message[] = [{ ...welcomeMessage, timestamp: new Date() }];
  for (const turn of turns) {
    const timestamp = new Date(turn.createdAt);
    messages.push(
      {
        id: `${turn.id}-question`,
        role: 'user',
        text: turn.question,
        timestamp,
      },
      {
        id: `${turn.id}-answer`,
        role: 'assistant',
        text: turn.answer,
        answer: {
          answer: turn.answer,
          confidence: turn.confidence,
          hasSufficientEvidence: turn.hasSufficientEvidence,
          provider: turn.provider,
          sources: turn.sources,
        },
        timestamp,
      }
    );
  }
  return messages;
}

interface AiStatus {
  provider: string;
  stats: {
    totalDocuments: number;
    publishedDocuments: number;
    totalChunks: number;
    embeddedChunks: number;
    coveragePercent: number;
  };
}

// â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const ConfidenceBadge: React.FC<{ confidence: string }> = ({ confidence }) => {
  const cfg: Record<string, { label: string; color: string; bg: string }> = {
    HIGH: { label: 'High confidence', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
    MEDIUM: { label: 'Medium confidence', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
    LOW: { label: 'Low confidence', color: '#f97316', bg: 'rgba(249,115,22,0.12)' },
    INSUFFICIENT: { label: 'Insufficient evidence', color: '#94a3b8', bg: 'rgba(148,163,184,0.12)' },
  };
  const c = cfg[confidence] || cfg.INSUFFICIENT;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '4px',
      padding: '2px 8px', borderRadius: '20px', fontSize: '11px', fontWeight: 600,
      color: c.color, background: c.bg, border: `1px solid ${c.color}30`,
    }}>
      {confidence === 'HIGH' && <CheckCircle size={10} />}
      {confidence === 'INSUFFICIENT' && <AlertCircle size={10} />}
      {c.label}
    </span>
  );
};

const SourceCard: React.FC<{ source: Source; index: number }> = ({ source, index }) => {
  const [expanded, setExpanded] = useState(false);
  const pct = Math.round(source.similarity * 100);
  return (
    <div style={{
      border: '1px solid var(--border)', borderRadius: '8px',
      overflow: 'hidden', fontSize: '12px',
    }}>
      <button
        onClick={() => setExpanded(!expanded)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: '8px',
          padding: '8px 10px', background: 'var(--bg-page)', border: 'none',
          cursor: 'pointer', textAlign: 'left', color: 'var(--text-secondary)',
        }}
      >
        <FileText size={12} style={{ color: 'var(--brand)', flexShrink: 0 }} />
        <span style={{ flex: 1, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          [{index + 1}] {source.documentTitle}
        </span>
        {(source.startPage || source.endPage || source.pageNumber) && (
          <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
            {source.startPage && source.endPage
              ? source.startPage === source.endPage
                ? `p.${source.startPage}`
                : `pp.${source.startPage}-${source.endPage}`
              : `p.${source.pageNumber}`}
          </span>
        )}
        <span style={{
          color: pct >= 70 ? '#22c55e' : pct >= 50 ? '#f59e0b' : '#94a3b8',
          fontWeight: 700, flexShrink: 0,
        }}>{pct}%</span>
        {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>
      {expanded && (
        <div style={{
          padding: '10px', background: 'var(--bg-content)',
          borderTop: '1px solid var(--border)',
          color: 'var(--text-secondary)', lineHeight: 1.6,
          fontSize: '11.5px',
        }}>
          <div style={{
            display: 'flex', gap: '8px', flexWrap: 'wrap',
            marginBottom: '8px',
          }}>
            {source.category && (
              <span style={{ padding: '1px 6px', borderRadius: '4px', background: 'var(--bg-page)', border: '1px solid var(--border)', fontSize: '10px' }}>
                {source.category}
              </span>
            )}
            <span style={{ padding: '1px 6px', borderRadius: '4px', background: 'var(--bg-page)', border: '1px solid var(--border)', fontSize: '10px' }}>
              Chunk #{source.chunkIndex}
            </span>
          </div>
          <p style={{ margin: 0, fontStyle: 'italic' }}>"{source.excerpt.slice(0, 400)}{source.excerpt.length > 400 ? '...' : ''}"</p>
        </div>
      )}
    </div>
  );
};

const MessageBubble: React.FC<{ message: Message }> = ({ message }) => {
  const [showSources, setShowSources] = useState(false);
  const isUser = message.role === 'user';

  return (
    <div style={{
      display: 'flex', gap: '10px', alignItems: 'flex-start',
      flexDirection: isUser ? 'row-reverse' : 'row',
      marginBottom: '20px',
    }}>
      {/* Avatar */}
      <div style={{
        width: '32px', height: '32px', borderRadius: '8px', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--brand)',
        color: '#fff',
      }}>
        {isUser ? <User size={15} /> : <Sparkles size={15} />}
      </div>

      {/* Content */}
      <div style={{ flex: 1, maxWidth: '82%' }}>
        {/* Loading state */}
        {message.loading && (
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            padding: '12px 16px', borderRadius: '12px',
            background: 'var(--bg-page)', border: '1px solid var(--border)',
            color: 'var(--text-muted)', fontSize: '13px',
          }}>
            <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
            Searching knowledge base¦
          </div>
        )}

        {/* Error state */}
        {message.error && !message.loading && (
          <div style={{
            padding: '12px 16px', borderRadius: '12px',
            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)',
            color: '#ef4444', fontSize: '13px', display: 'flex', gap: '8px', alignItems: 'flex-start',
          }}>
            <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
            {message.error}
          </div>
        )}

        {/* Normal user/AI text */}
        {!message.loading && !message.error && (
          <div>
            <div style={{
              padding: '12px 16px', borderRadius: '12px',
              background: isUser ? 'var(--brand)' : 'var(--bg-page)',
              border: isUser ? 'none' : '1px solid var(--border)',
              color: isUser ? '#fff' : 'var(--text-primary)',
              fontSize: '13.5px', lineHeight: 1.65,
              whiteSpace: 'pre-wrap',
            }}>
              {message.text}
            </div>

            {/* AI answer metadata */}
            {message.answer && (
              <div style={{ marginTop: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <ConfidenceBadge confidence={message.answer.confidence} />
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    via {message.answer.provider}
                  </span>
                  {message.answer.sources.length > 0 && (
                    <button
                      onClick={() => setShowSources(!showSources)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                        padding: '2px 8px', borderRadius: '20px', fontSize: '11px',
                        fontWeight: 600, border: '1px solid var(--border)',
                        background: 'var(--bg-page)', color: 'var(--text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      <BookOpen size={10} />
                      {message.answer.sources.length} source{message.answer.sources.length !== 1 ? 's' : ''}
                      {showSources ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
                    </button>
                  )}
                </div>

                {showSources && message.answer.sources.length > 0 && (
                  <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {message.answer.sources.map((src, i) => (
                      <SourceCard key={`${src.documentId}-${src.chunkIndex}`} source={src} index={i} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', textAlign: isUser ? 'right' : 'left' }}>
          {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    </div>
  );
};

// â”€â”€â”€ Main Component â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export const AiAssistant: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([{ ...welcomeMessage }]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<StoredConversation[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [showStatus, setShowStatus] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    api.get('/ai/status').then((r) => setStatus(r.data)).catch(() => { });
    const loadLatestConversation = async () => {
      try {
        setHistoryLoading(true);
        const { data: savedConversations } = await api.get<StoredConversation[]>('/ai/conversations');
        setConversations(savedConversations);
        if (savedConversations.length > 0) {
          const { data } = await api.get<StoredConversationDetail>(
            `/ai/conversations/${savedConversations[0].id}`
          );
          setConversationId(data.id);
          setMessages(messagesFromTurns(data.turns));
        }
      } catch {
        setHistoryError('Could not load saved chat history.');
      } finally {
        setHistoryLoading(false);
      }
    };
    loadLatestConversation();
  }, []);

  const openConversation = async (id: string) => {
    try {
      setHistoryLoading(true);
      setHistoryError('');
      const { data } = await api.get<StoredConversationDetail>(`/ai/conversations/${id}`);
      setConversationId(data.id);
      setMessages(messagesFromTurns(data.turns));
      setShowHistory(false);
    } catch {
      setHistoryError('Could not open this conversation.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const startNewChat = () => {
    setConversationId(null);
    setMessages([{ ...welcomeMessage, timestamp: new Date() }]);
    setHistoryError('');
    setShowHistory(false);
  };

  const sendMessage = async () => {
    const q = input.trim();
    if (!q || sending) return;

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
      timestamp: new Date(),
    };
    const loadingMsg: Message = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      text: '',
      loading: true,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg, loadingMsg]);
    setInput('');
    setSending(true);

    try {
      const { data } = await api.post<AiAskResponse>('/ai/ask', {
        question: q,
        conversationId: conversationId || undefined,
      });
      setConversationId(data.conversationId);
      const aiMsg: Message = {
        id: loadingMsg.id,
        role: 'assistant',
        text: data.answer,
        answer: data,
        timestamp: new Date(),
      };
      setMessages((prev) => prev.map((m) => (m.id === loadingMsg.id ? aiMsg : m)));
      try {
        const { data: savedConversations } = await api.get<StoredConversation[]>('/ai/conversations');
        setConversations(savedConversations);
        setHistoryError('');
      } catch {
        setHistoryError('Chat saved, but the history list could not be refreshed.');
      }
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || 'An error occurred. Please try again.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === loadingMsg.id ? { ...m, loading: false, error: errMsg, text: '' } : m
        )
      );
    } finally {
      setSending(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const suggestions = [
    'What is the leave policy?',
    'Explain the onboarding process',
    'What are the security guidelines?',
    'Summarize the IT policies',
  ];

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%',
      background: 'var(--bg-content)',
    }}>
      {/* Header */}
      <div style={{
        padding: '16px 20px', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', gap: '12px',
        background: 'var(--bg-page)',
      }}>
        <div style={{
          width: '36px', height: '36px', borderRadius: '10px', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--brand)',
        }}>
          <Sparkles size={18} color="#fff" />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-primary)' }}>
            KnowSphere AI
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Grounded answers from your organization's knowledge base
          </div>
        </div>
        <button
          onClick={startNewChat}
          disabled={sending}
          title="Start a new chat"
          style={{
            height: '32px', padding: '0 9px', border: '1px solid var(--border)',
            borderRadius: '8px', background: 'var(--bg-content)', cursor: sending ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-secondary)',
            opacity: sending ? 0.5 : 1, fontSize: '11px',
          }}
        >
          <Plus size={14} /> New
        </button>
        <button
          onClick={() => setShowHistory(!showHistory)}
          disabled={sending}
          title="Chat history"
          style={{
            width: '32px', height: '32px', border: '1px solid var(--border)',
            borderRadius: '8px', background: 'var(--bg-content)', cursor: sending ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-muted)', opacity: sending ? 0.5 : 1,
          }}
        >
          <History size={15} />
        </button>
        <button
          onClick={() => setShowStatus(!showStatus)}
          title="AI Status"
          style={{
            width: '32px', height: '32px', border: '1px solid var(--border)',
            borderRadius: '8px', background: 'var(--bg-content)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <Info size={15} />
        </button>
      </div>

      {showHistory && (
        <div style={{
          maxHeight: '240px', overflowY: 'auto', padding: '10px 16px',
          borderBottom: '1px solid var(--border)', background: 'var(--bg-content)',
        }}>
          <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Recent conversations
          </div>
          {historyError && (
            <div style={{ color: '#ef4444', fontSize: '12px', padding: '6px 0' }}>{historyError}</div>
          )}
          {historyLoading && (
            <div style={{ color: 'var(--text-muted)', fontSize: '12px', padding: '6px 0' }}>Loading history...</div>
          )}
          {!historyLoading && conversations.length === 0 && (
            <div style={{ color: 'var(--text-muted)', fontSize: '12px', padding: '6px 0' }}>No saved conversations yet.</div>
          )}
          {conversations.map((conversation) => (
            <button
              key={conversation.id}
              onClick={() => openConversation(conversation.id)}
              disabled={sending}
              style={{
                display: 'block', width: '100%', textAlign: 'left', padding: '8px',
                border: 'none', borderRadius: '6px', background: 'transparent',
                color: 'var(--text-primary)', cursor: sending ? 'default' : 'pointer',
                fontSize: '12px', opacity: sending ? 0.5 : 1,
              }}
            >
              <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {conversation.title}
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: '10px' }}>
                {conversation.turnCount} exchange{conversation.turnCount === 1 ? '' : 's'} · {new Date(conversation.updatedAt).toLocaleDateString()}
              </span>
            </button>
          ))}
        </div>
      )}

      {historyError && !showHistory && (
        <div style={{ padding: '6px 16px', color: '#ef4444', fontSize: '11px' }}>{historyError}</div>
      )}

      {/* Status panel */}
      {showStatus && status && (
        <div style={{
          padding: '12px 20px', borderBottom: '1px solid var(--border)',
          background: 'var(--bg-page)', display: 'flex', gap: '16px', flexWrap: 'wrap',
        }}>
          {[
            { label: 'Provider', value: status.provider },
            { label: 'Documents', value: `${status.stats.publishedDocuments} published` },
            { label: 'Chunks', value: status.stats.totalChunks },
            { label: 'Embedded', value: `${status.stats.embeddedChunks} (${status.stats.coveragePercent}%)` },
          ].map((item) => (
            <div key={item.label} style={{ fontSize: '11px' }}>
              <span style={{ color: 'var(--text-muted)' }}>{item.label}: </span>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{item.value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Messages */}
      <div style={{ flex: 1, overflow: 'auto', padding: '20px' }}>
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Suggestions (only when just the welcome message) */}
      {messages.length === 1 && (
        <div style={{ padding: '0 20px 12px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px' }}>
            Try asking:
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => { setInput(s); inputRef.current?.focus(); }}
                style={{
                  padding: '5px 10px', borderRadius: '20px', fontSize: '12px',
                  border: '1px solid var(--border)', background: 'var(--bg-page)',
                  color: 'var(--text-secondary)', cursor: 'pointer',
                  transition: 'border-color 150ms',
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div style={{
        padding: '12px 16px', borderTop: '1px solid var(--border)',
        background: 'var(--bg-page)',
      }}>
        <div style={{
          display: 'flex', gap: '8px', alignItems: 'flex-end',
          border: '1px solid var(--border)', borderRadius: '12px',
          background: 'var(--bg-content)', padding: '8px 10px',
          transition: 'border-color 200ms',
        }}
          onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--brand)')}
          onBlur={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
        >
          <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0, marginBottom: '2px' }} />
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question about your documents (Enter to send)"
            rows={1}
            style={{
              flex: 1, border: 'none', outline: 'none', resize: 'none',
              background: 'transparent', color: 'var(--text-primary)',
              fontSize: '13.5px', fontFamily: 'inherit', lineHeight: 1.5,
              maxHeight: '120px', overflowY: 'auto',
            }}
            onInput={(e) => {
              const t = e.currentTarget;
              t.style.height = 'auto';
              t.style.height = `${Math.min(t.scrollHeight, 120)}px`;
            }}
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || sending}
            style={{
              width: '32px', height: '32px', borderRadius: '8px', border: 'none',
              background: input.trim() && !sending ? 'var(--brand)' : 'var(--border)',
              color: input.trim() && !sending ? '#fff' : 'var(--text-muted)',
              cursor: input.trim() && !sending ? 'pointer' : 'default',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, transition: 'background 200ms',
            }}
          >
            {sending
              ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
              : <Send size={14} />
            }
          </button>
        </div>
        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '6px', textAlign: 'center' }}>
          Answers are grounded in your organization's documents. Always verify critical information.
        </div>
      </div>
    </div>
  );
};


