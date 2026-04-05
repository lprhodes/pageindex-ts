import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Diolog PageIndex',
  description: 'Vectorless, reasoning-based RAG document processing',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {children}
        <style>{`
          :root {
            --bg-base: #0a0a0c;
            --bg-surface: #121216;
            --bg-elevated: #1a1a20;
            --border-subtle: #24242c;
            --border-hover: #3a3a44;
            
            --text-primary: #f2f2f4;
            --text-secondary: #a1a1aa;
            --text-tertiary: #71717a;
            
            --accent-main: #e8a968;
            --accent-light: rgba(232, 169, 104, 0.15);
            --accent-glow: rgba(232, 169, 104, 0.3);
            
            --status-success: #34d399;
            --status-pending: #fbbf24;
            --status-error: #ef4444;
            --status-processing: #60a5fa;
            
            --font-sans: 'Inter', system-ui, -apple-system, sans-serif;
            --font-mono: 'JetBrains Mono', monospace;
          }

          *, *::before, *::after { box-sizing: border-box; }
          
          body {
            margin: 0;
            font-family: var(--font-sans);
            background-color: var(--bg-base);
            color: var(--text-primary);
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            min-height: 100vh;
          }
          
          body::before {
            content: '';
            position: fixed;
            inset: 0;
            background: radial-gradient(circle at 50% 0%, var(--accent-light), transparent 60%);
            pointer-events: none;
            z-index: 0;
          }

          ::selection {
            background: var(--accent-glow);
            color: #fff;
          }

          input::placeholder { color: var(--text-tertiary); }
          
          input:focus, button:focus { 
            outline: none; 
          }

          a { transition: all 0.2s ease; }
          a:hover { opacity: 0.8; }
          button { transition: all 0.2s ease; }

          @keyframes fadeUp {
            from { opacity: 0; transform: translateY(12px); }
            to { opacity: 1; transform: translateY(0); }
          }
          
          @keyframes pulseSoft {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.6; }
          }
          
          @keyframes spin {
            to { transform: rotate(360deg); }
          }

          .mono { font-family: var(--font-mono); }
          .fade-up { animation: fadeUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) both; }
          
          .result-card { 
            transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            background-color: var(--bg-surface);
            border: 1px solid var(--border-subtle);
          }
          .result-card:hover { 
            border-color: var(--border-hover); 
            transform: translateY(-2px);
            box-shadow: 0 8px 24px -8px rgba(0, 0, 0, 0.5);
          }
          
          .glass-panel {
            background: rgba(18, 18, 22, 0.6);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(255, 255, 255, 0.05);
          }

          pre::-webkit-scrollbar { width: 6px; height: 6px; }
          pre::-webkit-scrollbar-track { background: transparent; }
          pre::-webkit-scrollbar-thumb { background: var(--border-hover); border-radius: 3px; }
          
          .segmented-control {
            display: inline-flex;
            background: var(--bg-elevated);
            padding: 4px;
            border-radius: 8px;
            border: 1px solid var(--border-subtle);
          }
          
          .segmented-btn {
            padding: 6px 14px;
            font-size: 12px;
            font-weight: 500;
            border-radius: 6px;
            border: none;
            background: transparent;
            color: var(--text-secondary);
            cursor: pointer;
            transition: all 0.2s;
          }
          
          .segmented-btn.active {
            background: var(--bg-surface);
            color: var(--text-primary);
            box-shadow: 0 1px 3px rgba(0,0,0,0.3);
            border: 1px solid var(--border-subtle);
          }
          
          .segmented-btn:not(.active):hover {
            color: var(--text-primary);
          }
        `}</style>
      </body>
    </html>
  );
}
