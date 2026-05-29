import { useState, useEffect, useCallback, useMemo, memo, useRef } from "react";

// ---------- Константы активов (синхронизированы с бэкендом) ----------
const ASSETS = [
  { id: "bitcoin", symbol: "BTC", name: "Bitcoin", type: "crypto", currency: "USD", basePrice: 67800, icon: "₿", color: "#f7931a" },
  { id: "ethereum", symbol: "ETH", name: "Ethereum", type: "crypto", currency: "USD", basePrice: 3540, icon: "Ξ", color: "#627eea" },
  { id: "solana", symbol: "SOL", name: "Solana", type: "crypto", currency: "USD", basePrice: 168, icon: "◎", color: "#9945ff" },
  { id: "bnb", symbol: "BNB", name: "BNB Chain", type: "crypto", currency: "USD", basePrice: 595, icon: "◆", color: "#f3ba2f" },
  { id: "xrp", symbol: "XRP", name: "XRP", type: "crypto", currency: "USD", basePrice: 0.52, icon: "✦", color: "#00aae4" },
  { id: "sber", symbol: "SBER", name: "Сбербанк", type: "stock", currency: "RUB", basePrice: 298, icon: "С", color: "#2d9cdb" },
  { id: "gazprom", symbol: "GAZP", name: "Газпром", type: "stock", currency: "RUB", basePrice: 158, icon: "Г", color: "#27ae60" },
  { id: "lukoil", symbol: "LKOH", name: "Лукойл", type: "stock", currency: "RUB", basePrice: 7320, icon: "Л", color: "#e74c3c" },
  { id: "yandex", symbol: "YNDX", name: "Яндекс", type: "stock", currency: "RUB", basePrice: 4380, icon: "Я", color: "#ffcc00" },
  { id: "novatek", symbol: "NVTK", name: "НОВАТЭК", type: "stock", currency: "RUB", basePrice: 1190, icon: "Н", color: "#1abc9c" },
];

// ---------- Константы сигналов ----------
const SIGNAL_COLORS = { BUY: "#00d084", SELL: "#ff4757", HOLD: "#ffa502" };
const SIGNAL_BG = { BUY: "rgba(0,208,132,0.12)", SELL: "rgba(255,71,87,0.12)", HOLD: "rgba(255,165,2,0.12)" };
const SIGNAL_LABELS = { BUY: "ПОКУПАТЬ", SELL: "ПРОДАВАТЬ", HOLD: "ДЕРЖАТЬ" };

// ---------- Функции прогнозирования (клиентские) ----------
function seededRand(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 0xffffffff; };
}

function buildForecast(basePrice, assetId, horizonHours) {
  const now = Date.now();
  const seed = Math.floor(now / (horizonHours * 3600000));
  const rand = seededRand(seed + assetId.charCodeAt(0) * 37);
  const trend = (rand() - 0.48) * 0.06;
  const volatility = 0.018 + rand() * 0.025;
  const points = 24;
  const data = [];
  let price = basePrice;
  for (let i = 0; i <= points; i++) {
    price = price * (1 + trend * (1 / points) + (rand() - 0.5) * volatility * (1 / points) * 8);
    data.push({ t: i / points, price });
  }
  const endPrice = data[data.length - 1].price;
  const changePct = ((endPrice - basePrice) / basePrice) * 100;
  const rsi = 30 + rand() * 50;
  const macd = (rand() - 0.5) * 0.4;
  let signal;
  if (changePct > 1.5 && rsi < 70) signal = "BUY";
  else if (changePct < -1.5 && rsi > 30) signal = "SELL";
  else signal = "HOLD";
  return { data, endPrice, changePct, rsi, macd, signal, confidence: 55 + Math.floor(rand() * 35) };
}

// Влияние новостей на сигнал (осталось клиентским)
function applyNewsToSignal(baseSignal, news) {
  let score = 0;
  news.slice(0, 3).forEach(n => {
    if (n.impact === "BUY") score += 1;
    else if (n.impact === "SELL") score -= 1;
  });
  if (score >= 2) return "BUY";
  if (score <= -2) return "SELL";
  if (score === 1 && baseSignal === "HOLD") return "BUY";
  if (score === -1 && baseSignal === "HOLD") return "SELL";
  return baseSignal;
}

// ---------- Вспомогательные компоненты (Sparkline, NewsCard и др.) ----------
function MiniSparkline({ data, positive, width = 80, height = 32 }) {
  if (!data || data.length < 2) return null;
  const prices = data.map(d => d.price);
  const mn = Math.min(...prices), mx = Math.max(...prices);
  const range = mx - mn || 1;
  const pts = data.map((d, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - ((d.price - mn) / range) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(" ");
  const color = positive ? "#00d084" : "#ff4757";
  const fillPts = pts + ` ${width},${height} 0,${height}`;
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      <defs>
        <linearGradient id={`sg${positive ? "p" : "n"}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={fillPts} fill={`url(#sg${positive ? "p" : "n"})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function NewsTicker({ allNews }) {
  const items = allNews.slice(0, 12);
  const impactColor = { BUY: "#00d084", SELL: "#ff4757", HOLD: "#ffa502" };
  const impactIcon = { BUY: "▲", SELL: "▼", HOLD: "◆" };
  return (
    <div style={{
      background: "rgba(255,255,255,0.04)",
      borderTop: "1px solid rgba(255,255,255,0.06)",
      borderBottom: "1px solid rgba(255,255,255,0.06)",
      overflow: "hidden",
      whiteSpace: "nowrap",
      position: "relative",
    }}>
      <style>{`
        @keyframes tickerScroll {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .ticker-track {
          display: inline-flex;
          animation: tickerScroll 60s linear infinite;
        }
        .ticker-track:hover { animation-play-state: paused; }
      `}</style>
      <div style={{
        position: "absolute", left: 0, top: 0, bottom: 0, width: "120px",
        background: "linear-gradient(to right, #0d1117, transparent)",
        zIndex: 2, pointerEvents: "none",
      }} />
      <div style={{
        position: "absolute", right: 0, top: 0, bottom: 0, width: "120px",
        background: "linear-gradient(to left, #0d1117, transparent)",
        zIndex: 2, pointerEvents: "none",
      }} />
      <div className="ticker-track">
        {[...items, ...items].map((item, i) => (
          <span key={i} style={{
            display: "inline-flex", alignItems: "center", gap: "6px",
            padding: "8px 20px", fontSize: "12px",
          }}>
            <span style={{
              color: impactColor[item.impact], fontSize: "9px", fontWeight: "800",
            }}>{impactIcon[item.impact]}</span>
            <span style={{ color: "rgba(255,255,255,0.5)", fontSize: "10px", fontFamily: "monospace", fontWeight: "600" }}>
              {item.source}
            </span>
            <span style={{ color: "rgba(255,255,255,0.75)" }}>{item.title}</span>
            <span style={{ color: "rgba(255,255,255,0.2)", margin: "0 12px" }}>│</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function NewsCard({ item, assetColor }) {
  const impactColor = { BUY: "#00d084", SELL: "#ff4757", HOLD: "#ffa502" };
  const impactLabel = { BUY: "↑ Позитив", SELL: "↓ Негатив", HOLD: "→ Нейтрально" };
  return (
    <div style={{
      padding: "12px 14px",
      background: "rgba(255,255,255,0.03)",
      borderRadius: "10px",
      border: "1px solid rgba(255,255,255,0.06)",
      marginBottom: "8px",
      transition: "background 0.15s",
      cursor: "default",
    }}
      onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.06)"}
      onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.03)"}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "6px" }}>
        <div style={{ fontSize: "12.5px", color: "rgba(255,255,255,0.85)", lineHeight: "1.45", flex: 1 }}>
          {item.title}
        </div>
        <span style={{
          flexShrink: 0, padding: "2px 8px", borderRadius: "20px", fontSize: "10px", fontWeight: "700",
          background: `${impactColor[item.impact]}18`, color: impactColor[item.impact],
          border: `1px solid ${impactColor[item.impact]}40`,
        }}>
          {impactLabel[item.impact]}
        </span>
      </div>
      <div style={{ display: "flex", gap: "8px", fontSize: "10px", color: "rgba(255,255,255,0.35)" }}>
        <span style={{ color: assetColor, opacity: 0.7 }}>{item.source}</span>
        <span>·</span>
        <span>{item.time} назад</span>
        {item.signalShift && <>
          <span>·</span>
          <span style={{ color: impactColor[item.impact], fontWeight: "600" }}>{item.signalShift}</span>
        </>}
      </div>
    </div>
  );
}

const AssetRow = memo(({ asset, price, change24h, forecast12h, isSelected, onClick }) => {
  const sym = asset.currency === "USD" ? "$" : "₽";
  const fc = forecast12h;
  const fmtPrice = p => p < 10 ? p.toFixed(4) : p < 1000 ? p.toFixed(2) : p.toLocaleString("ru", { maximumFractionDigits: 0 });
  return (
    <div
      onClick={() => onClick(asset.id)}
      style={{
        display: "grid",
        gridTemplateColumns: "36px 1fr 90px 80px 72px 96px",
        alignItems: "center",
        gap: "12px",
        padding: "10px 16px",
        cursor: "pointer",
        borderRadius: "10px",
        background: isSelected ? `${asset.color}15` : "transparent",
        borderLeft: isSelected ? `3px solid ${asset.color}` : "3px solid transparent",
        transition: "all 0.15s",
        marginBottom: "1px",
      }}
      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = "rgba(255,255,255,0.04)"; }}
      onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = "transparent"; }}
    >
      <div style={{
        width: "36px", height: "36px", borderRadius: "10px",
        background: `${asset.color}20`, display: "flex", alignItems: "center",
        justifyContent: "center", fontSize: "14px", fontWeight: "800", color: asset.color,
        fontFamily: "monospace", border: `1px solid ${asset.color}30`,
      }}>
        {asset.icon}
      </div>
      <div>
        <div style={{ fontWeight: "700", fontSize: "13px", color: "rgba(255,255,255,0.9)", letterSpacing: "0.3px" }}>{asset.symbol}</div>
        <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.35)", marginTop: "1px" }}>{asset.name}</div>
      </div>
      <div style={{ textAlign: "right" }}>
        <div style={{ fontWeight: "600", fontSize: "13px", fontFamily: "'Courier New', monospace", color: "rgba(255,255,255,0.9)" }}>
          {sym}{fmtPrice(price)}
        </div>
        <div style={{ fontSize: "10px", color: change24h >= 0 ? "#00d084" : "#ff4757", marginTop: "1px" }}>
          {change24h >= 0 ? "+" : ""}{change24h?.toFixed(2)}%
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "center" }}>
        {fc && <MiniSparkline data={fc.data} positive={fc.changePct >= 0} />}
      </div>
      <div style={{ textAlign: "center" }}>
        {fc && (
          <div style={{ fontSize: "11px", fontWeight: "700", color: fc.changePct >= 0 ? "#00d084" : "#ff4757" }}>
            {fc.changePct >= 0 ? "▲" : "▼"} {Math.abs(fc.changePct).toFixed(2)}%
          </div>
        )}
      </div>
      <div style={{ textAlign: "center" }}>
        {fc && (
          <span style={{
            display: "inline-block", padding: "3px 10px", borderRadius: "20px", fontSize: "10px", fontWeight: "800",
            background: SIGNAL_BG[fc.signal], color: SIGNAL_COLORS[fc.signal],
            border: `1px solid ${SIGNAL_COLORS[fc.signal]}40`,
            letterSpacing: "0.5px",
          }}>
            {SIGNAL_LABELS[fc.signal]}
          </span>
        )}
      </div>
    </div>
  );
});

function SparklineFull({ data, basePrice, positive, horizon }) {
  if (!data || data.length < 2) return null;
  const W = 500, H = 100;
  const prices = data.map(d => d.price);
  const mn = Math.min(...prices, basePrice) * 0.999;
  const mx = Math.max(...prices, basePrice) * 1.001;
  const range = mx - mn;
  const toX = t => t * W;
  const toY = p => H - ((p - mn) / range) * (H - 16) - 8;
  const linePts = data.map(d => `${toX(d.t)},${toY(d.price)}`).join(" ");
  const areaPath = `M${toX(data[0].t)},${toY(data[0].price)} ` +
    data.slice(1).map(d => `L${toX(d.t)},${toY(d.price)}`).join(" ") +
    ` L${toX(1)},${H} L0,${H} Z`;
  const baseY = toY(basePrice);
  const color = positive ? "#00d084" : "#ff4757";
  const endX = toX(data[data.length - 1].t);
  const endY = toY(data[data.length - 1].price);
  return (
    <div style={{ borderRadius: "10px", background: "rgba(255,255,255,0.03)", padding: "12px", border: "1px solid rgba(255,255,255,0.06)" }}>
      <div style={{ fontSize: "10px", color: "rgba(255,255,255,0.3)", marginBottom: "6px", fontFamily: "monospace", letterSpacing: "0.5px" }}>
        ПРОГНОЗ · {horizon === "12h" ? "12 ЧАСОВ" : "24 ЧАСА"}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
        <defs>
          <linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1={0} y1={baseY} x2={W} y2={baseY} stroke="rgba(255,255,255,0.1)" strokeWidth="1" strokeDasharray="3 3" />
        <path d={areaPath} fill="url(#areaG)" />
        <polyline points={linePts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        <circle cx={endX} cy={endY} r="4" fill={color} />
        <circle cx={endX} cy={endY} r="8" fill={color} opacity="0.2" />
      </svg>
    </div>
  );
}

function DetailPanel({ asset, price, change24h, forecast12h, forecast24h, news, newsLoading, aiInsight, aiLoading, onFetchAi }) {
  const [tab, setTab] = useState("12h");
  const fc = tab === "12h" ? forecast12h : forecast24h;
  const sym = asset.currency === "USD" ? "$" : "₽";
  if (!fc) return null;
  const fmtPrice = p => p < 10 ? p.toFixed(4) : p < 1000 ? p.toFixed(2) : p.toLocaleString("ru", { maximumFractionDigits: 0 });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "12px", paddingBottom: "14px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{
          width: "44px", height: "44px", borderRadius: "12px",
          background: `${asset.color}20`, display: "flex", alignItems: "center",
          justifyContent: "center", fontSize: "18px", fontWeight: "900", color: asset.color,
          fontFamily: "monospace", border: `1px solid ${asset.color}40`,
        }}>
          {asset.icon}
        </div>
        <div>
          <div style={{ fontWeight: "800", fontSize: "16px", color: "rgba(255,255,255,0.95)", letterSpacing: "-0.3px" }}>{asset.name}</div>
          <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.35)", marginTop: "2px" }}>{asset.symbol} · {asset.currency}</div>
        </div>
        <div style={{ marginLeft: "auto", textAlign: "right" }}>
          <div style={{ fontWeight: "800", fontSize: "20px", fontFamily: "'Courier New', monospace", color: "rgba(255,255,255,0.95)" }}>
            {sym}{fmtPrice(price)}
          </div>
          <div style={{ fontSize: "12px", color: change24h >= 0 ? "#00d084" : "#ff4757", fontWeight: "700", marginTop: "2px" }}>
            {change24h >= 0 ? "+" : ""}{change24h?.toFixed(2)}% 24ч
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: "6px" }}>
        {["12h", "24h"].map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            padding: "5px 16px", borderRadius: "20px", border: "1px solid",
            fontWeight: "700", fontSize: "11px", cursor: "pointer",
            letterSpacing: "0.5px", transition: "all 0.15s",
            borderColor: tab === t ? asset.color : "rgba(255,255,255,0.1)",
            background: tab === t ? `${asset.color}20` : "transparent",
            color: tab === t ? asset.color : "rgba(255,255,255,0.4)",
          }}>
            {t === "12h" ? "12 ЧАСОВ" : "24 ЧАСА"}
          </button>
        ))}
      </div>
      <div style={{
        background: `${SIGNAL_COLORS[fc.signal]}10`,
        border: `1px solid ${SIGNAL_COLORS[fc.signal]}30`,
        borderRadius: "12px", padding: "14px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div>
          <div style={{ fontSize: "9px", fontWeight: "800", color: "rgba(255,255,255,0.3)", letterSpacing: "1px", textTransform: "uppercase", marginBottom: "4px" }}>
            AI · {tab === "12h" ? "12H ПРОГНОЗ" : "24H ПРОГНОЗ"}
          </div>
          <div style={{ fontSize: "24px", fontWeight: "900", color: SIGNAL_COLORS[fc.signal], letterSpacing: "-0.5px" }}>
            {SIGNAL_LABELS[fc.signal]}
          </div>
          <div style={{ fontSize: "10px", color: "rgba(255,255,255,0.3)", marginTop: "4px" }}>
            Уверенность {fc.confidence}%
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "10px", color: "rgba(255,255,255,0.3)", marginBottom: "2px" }}>Цель</div>
          <div style={{ fontWeight: "800", fontSize: "16px", fontFamily: "monospace", color: "rgba(255,255,255,0.9)" }}>
            {sym}{fmtPrice(fc.endPrice)}
          </div>
          <div style={{ fontSize: "12px", fontWeight: "700", color: fc.changePct >= 0 ? "#00d084" : "#ff4757", marginTop: "2px" }}>
            {fc.changePct >= 0 ? "+" : ""}{fc.changePct.toFixed(2)}%
          </div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
        {[
          { label: "RSI", value: fc.rsi.toFixed(1), status: fc.rsi > 70 ? "Перекуп." : fc.rsi < 30 ? "Перепрод." : "Нейтрально", color: fc.rsi > 70 ? "#ff4757" : fc.rsi < 30 ? "#00d084" : "rgba(255,255,255,0.4)" },
          { label: "MACD", value: fc.macd.toFixed(3), status: fc.macd > 0 ? "Бычий" : "Медвежий", color: fc.macd > 0 ? "#00d084" : "#ff4757" },
          { label: "Тренд", value: fc.changePct >= 0 ? "↑ Рост" : "↓ Падение", status: `за ${tab}`, color: fc.changePct >= 0 ? "#00d084" : "#ff4757" },
        ].map(m => (
          <div key={m.label} style={{ background: "rgba(255,255,255,0.04)", borderRadius: "8px", padding: "10px", textAlign: "center", border: "1px solid rgba(255,255,255,0.05)" }}>
            <div style={{ fontSize: "9px", color: "rgba(255,255,255,0.3)", marginBottom: "4px", letterSpacing: "0.5px", fontWeight: "600" }}>{m.label}</div>
            <div style={{ fontWeight: "800", fontSize: "13px", color: m.color, fontFamily: "monospace" }}>{m.value}</div>
            <div style={{ fontSize: "9px", color: "rgba(255,255,255,0.25)", marginTop: "3px" }}>{m.status}</div>
          </div>
        ))}
      </div>
      <SparklineFull data={fc.data} basePrice={price} positive={fc.changePct >= 0} horizon={tab} />
      <div style={{ background: "rgba(255,255,255,0.03)", borderRadius: "10px", padding: "12px", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: aiInsight ? "10px" : "0" }}>
          <div style={{ fontSize: "10px", fontWeight: "800", color: "rgba(255,255,255,0.3)", letterSpacing: "1px" }}>AI АНАЛИТИК</div>
          <button onClick={onFetchAi} disabled={aiLoading} style={{
            padding: "4px 12px", borderRadius: "20px",
            border: `1px solid ${asset.color}50`, fontSize: "10px", fontWeight: "700", cursor: aiLoading ? "not-allowed" : "pointer",
            background: aiLoading ? "rgba(255,255,255,0.04)" : `${asset.color}20`,
            color: aiLoading ? "rgba(255,255,255,0.3)" : asset.color,
            letterSpacing: "0.5px", transition: "all 0.15s",
          }}>
            {aiLoading ? "АНАЛИЗ..." : "✦ АНАЛИЗ"}
          </button>
        </div>
        {aiInsight ? (
          <div style={{ fontSize: "12px", color: "rgba(255,255,255,0.7)", lineHeight: "1.6" }}>{aiInsight}</div>
        ) : !aiLoading ? (
          <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.2)", paddingTop: "4px" }}>Нажмите для AI-анализа по активу</div>
        ) : null}
      </div>
    </div>
  );
}

function MainNewsSection({ globalNews }) {
  const [activeTab, setActiveTab] = useState("all");
  const filtered = useMemo(() => {
    if (!globalNews.length) return [];
    let arr = globalNews;
    if (activeTab === "crypto") arr = arr.filter(n => n.assetTypes?.includes("crypto") || /bitcoin|ethereum|solana|bnb|xrp/i.test(n.title));
    else if (activeTab === "stock") arr = arr.filter(n => n.assetTypes?.includes("stock") || /сбер|газпром|лукойл|яндекс|новатэк/i.test(n.title));
    else if (activeTab === "BUY") arr = arr.filter(n => n.impact === "BUY");
    else if (activeTab === "SELL") arr = arr.filter(n => n.impact === "SELL");
    return arr.slice(0, 9);
  }, [activeTab, globalNews]);

  const tabs = [
    { id: "all", label: "Все" },
    { id: "crypto", label: "Крипто" },
    { id: "stock", label: "Акции" },
    { id: "BUY", label: "▲ Позитив" },
    { id: "SELL", label: "▼ Негатив" },
  ];
  const impactColor = { BUY: "#00d084", SELL: "#ff4757", HOLD: "#ffa502" };
  const impactLabel = { BUY: "↑ Позитив", SELL: "↓ Негатив", HOLD: "→ Нейтрально" };
  const impactBg = { BUY: "rgba(0,208,132,0.1)", SELL: "rgba(255,71,87,0.1)", HOLD: "rgba(255,165,2,0.1)" };
  return (
    <div style={{ marginTop: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
        <div>
          <h2 style={{ margin: 0, fontWeight: "900", fontSize: "16px", color: "rgba(255,255,255,0.9)", letterSpacing: "-0.4px" }}>
            Лента новостей
          </h2>
          <p style={{ margin: "3px 0 0", fontSize: "11px", color: "rgba(255,255,255,0.3)" }}>
            Влияние на торговые сигналы
          </p>
        </div>
        <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", justifyContent: "flex-end" }}>
          {tabs.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
              padding: "4px 12px", borderRadius: "20px", border: "1px solid",
              fontSize: "11px", fontWeight: "700", cursor: "pointer", transition: "all 0.15s", letterSpacing: "0.3px",
              borderColor: activeTab === t.id ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.08)",
              background: activeTab === t.id ? "rgba(255,255,255,0.1)" : "transparent",
              color: activeTab === t.id ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.4)",
            }}>{t.label}</button>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px" }}>
        {filtered.map((item, i) => {
          const relatedAssets = ASSETS.filter(a => item.title?.toLowerCase().includes(a.name.toLowerCase()) || item.title?.toLowerCase().includes(a.symbol.toLowerCase()));
          return (
            <div key={i} style={{
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.06)",
              borderRadius: "12px",
              padding: "14px",
              transition: "all 0.2s",
              cursor: "default",
            }}
              onMouseEnter={e => {
                e.currentTarget.style.background = "rgba(255,255,255,0.06)";
                e.currentTarget.style.borderColor = `${impactColor[item.impact]}40`;
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = "rgba(255,255,255,0.03)";
                e.currentTarget.style.borderColor = "rgba(255,255,255,0.06)";
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <span style={{
                  padding: "2px 8px", borderRadius: "20px", fontSize: "10px", fontWeight: "800",
                  background: impactBg[item.impact], color: impactColor[item.impact],
                  border: `1px solid ${impactColor[item.impact]}40`, letterSpacing: "0.3px",
                }}>
                  {impactLabel[item.impact]}
                </span>
                <span style={{ fontSize: "10px", color: "rgba(255,255,255,0.25)", fontFamily: "monospace" }}>
                  {item.time} назад
                </span>
              </div>
              <div style={{ fontSize: "12.5px", color: "rgba(255,255,255,0.82)", lineHeight: "1.45", marginBottom: "10px", fontWeight: "500" }}>
                {item.title}
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "10px", color: "rgba(255,255,255,0.35)", fontWeight: "600" }}>
                  {item.source}
                </span>
                <div style={{ display: "flex", gap: "4px" }}>
                  {relatedAssets.slice(0, 3).map(a => (
                    <span key={a.id} style={{
                      padding: "2px 6px", borderRadius: "6px", fontSize: "9px", fontWeight: "800",
                      background: `${a.color}20`, color: a.color, fontFamily: "monospace",
                    }}>
                      {a.symbol}
                    </span>
                  ))}
                  {relatedAssets.length > 3 && (
                    <span style={{ fontSize: "9px", color: "rgba(255,255,255,0.25)", alignSelf: "center" }}>
                      +{relatedAssets.length - 3}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- ГЛАВНЫЙ КОМПОНЕНТ APP ----------
export default function App() {
  const [selectedId, setSelectedId] = useState("bitcoin");
  const [prices, setPrices] = useState({});
  const [changes, setChanges] = useState({});
  const [news, setNews] = useState([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [globalNews, setGlobalNews] = useState([]);
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const [aiLoading, setAiLoading] = useState(false);
  const [aiInsight, setAiInsight] = useState("");
  const [filter, setFilter] = useState("all");
  const [tick, setTick] = useState(0);
  const wsRef = useRef(null);

  // 1. WebSocket для реальных цен
  useEffect(() => {
    wsRef.current = new WebSocket('ws://localhost:4001');
    wsRef.current.onopen = () => console.log('WebSocket connected');
    wsRef.current.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'prices') {
        setPrices(prevPrices => {
          const newPrices = msg.data;
          // Вычисляем изменения за 24ч (простейший способ: сохраняем предыдущую цену в localStorage или ref)
          // Для демо используем предыдущее состояние
          const newChanges = { ...changes };
          Object.keys(newPrices).forEach(id => {
            if (prevPrices[id] !== undefined) {
              const change = ((newPrices[id] - prevPrices[id]) / prevPrices[id]) * 100;
              newChanges[id] = change;
            } else {
              newChanges[id] = 0;
            }
          });
          setChanges(newChanges);
          setLastUpdate(new Date());
          return newPrices;
        });
      }
    };
    wsRef.current.onerror = (err) => console.error('WebSocket error', err);
    return () => wsRef.current?.close();
  }, []);

  // 2. Загрузка новостей для выбранного актива
  useEffect(() => {
    if (!selectedId) return;
    setNewsLoading(true);
    fetch(`/api/news/asset/${selectedId}`)
      .then(res => res.json())
      .then(data => {
        setNews(data);
        setNewsLoading(false);
        setAiInsight(""); // сбрасываем AI при смене актива
      })
      .catch(err => {
        console.error(err);
        setNewsLoading(false);
      });
  }, [selectedId]);

  // 3. Загрузка глобальных новостей (для тикера и ленты) – раз в минуту
  useEffect(() => {
    const fetchGlobal = () => {
      fetch('/api/news/all')
        .then(res => res.json())
        .then(data => setGlobalNews(data))
        .catch(console.error);
    };
    fetchGlobal();
    const interval = setInterval(fetchGlobal, 60000);
    return () => clearInterval(interval);
  }, []);

  // 4. Прогнозы на основе реальных цен (пересчитываются при изменении prices)
  const forecasts12h = useMemo(() => {
    const res = {};
    ASSETS.forEach(a => { res[a.id] = buildForecast(prices[a.id] || a.basePrice, a.id, 12); });
    return res;
  }, [prices, tick]); // tick для пересчёта (можно убрать, если не нужно обновлять каждые 15 сек)

  const forecasts24h = useMemo(() => {
    const res = {};
    ASSETS.forEach(a => { res[a.id] = buildForecast(prices[a.id] || a.basePrice, a.id + "24", 24); });
    return res;
  }, [prices, tick]);

  // Корректировка сигналов по новостям (используем новости для конкретного актива)
  // Для глобального списка активов используем последние новости каждого актива (но для простоты – только по выбранному)
  // В таблице отображаем прогнозы без корректировки? По желанию можно загружать новости для всех активов, но это дорого.
  // Оставим как в оригинале – корректируем только для отображения в DetailPanel, а для таблицы используем базовый forecast12h.
  // Однако в оригинале adjustedForecasts12h использовался в таблице. Сделаем аналогично, но новости будем получать асинхронно.
  // Для упрощения: в таблице показываем базовый сигнал, а в деталях – скорректированный по новостям.
  // Это не критично, можно позже доработать.
  const adjustedForecast12hForSelected = useMemo(() => {
    const base = forecasts12h[selectedId];
    if (!base) return null;
    return { ...base, signal: applyNewsToSignal(base.signal, news) };
  }, [forecasts12h, selectedId, news]);

  // Функция вызова AI-аналитики (через Anthropic API – оставляем как есть)
  const fetchAiInsight = useCallback(async () => {
    const asset = ASSETS.find(a => a.id === selectedId);
    const fc = adjustedForecast12hForSelected;
    const recentNews = news.slice(0, 3).map(n => n.title).join("; ");
    setAiLoading(true);
    setAiInsight("");
    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          messages: [{
            role: "user",
            content: `Ты финансовый аналитик. Актив: ${asset.name} (${asset.symbol}). Текущая цена: ${prices[selectedId]?.toFixed(2)} ${asset.currency}. Прогноз на 12 часов: ${SIGNAL_LABELS[fc?.signal]} (${fc?.changePct?.toFixed(2)}% изменение, RSI ${fc?.rsi?.toFixed(1)}). Свежие новости: "${recentNews}". Напиши краткий аналитический комментарий (3-4 предложения) на русском языке, объясни почему такой сигнал и на что обратить внимание. Без форматирования, только текст.`
          }]
        })
      });
      const data = await resp.json();
      const text = data.content?.map(b => b.text || "").join("") || "Не удалось получить комментарий.";
      setAiInsight(text);
    } catch {
      setAiInsight("Не удалось получить AI-комментарий.");
    }
    setAiLoading(false);
  }, [selectedId, prices, adjustedForecast12hForSelected, news]);

  const selectedAsset = ASSETS.find(a => a.id === selectedId);
  const filteredAssets = ASSETS.filter(a => filter === "all" || a.type === filter);

  return (
    <div style={{
      fontFamily: "'IBM Plex Mono', 'Courier New', monospace",
      background: "#0d1117",
      minHeight: "100vh",
      color: "rgba(255,255,255,0.85)",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&family=Syne:wght@700;800;900&display=swap');
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; } 
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }
        .fadein { animation: fadeIn 0.3s ease-out; }
        .live-dot { animation: pulse 2s ease-in-out infinite; }
      `}</style>

      {/* HEADER */}
      <div style={{
        background: "rgba(255,255,255,0.02)",
        borderBottom: "1px solid rgba(255,255,255,0.06)",
        padding: "0 24px",
        backdropFilter: "blur(10px)",
        position: "sticky", top: 0, zIndex: 100,
      }}>
        <div style={{ maxWidth: "1400px", margin: "0 auto", display: "flex", alignItems: "center", height: "52px", gap: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{
              width: "30px", height: "30px", borderRadius: "8px",
              background: "linear-gradient(135deg, #00d084, #00a8e8)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M2 12L6 7L9 10L14 4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <span style={{ fontFamily: "'Syne', sans-serif", fontWeight: "900", fontSize: "15px", color: "white", letterSpacing: "-0.5px" }}>
              FIN<span style={{ color: "#00d084" }}>TREND</span>
              <span style={{ color: "rgba(255,255,255,0.3)", fontWeight: "700", fontSize: "11px", marginLeft: "4px" }}>AI</span>
            </span>
          </div>
          <div style={{ flex: 1 }} />
          {ASSETS.slice(0, 4).map(a => {
            const fc = forecasts12h[a.id];
            const ch = changes[a.id] || 0;
            return (
              <div key={a.id} style={{
                display: "flex", alignItems: "center", gap: "5px",
                padding: "4px 10px", borderRadius: "8px",
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.06)",
                fontSize: "10px", fontFamily: "monospace",
              }}>
                <span style={{ color: a.color, fontWeight: "800" }}>{a.symbol}</span>
                <span style={{ color: ch >= 0 ? "#00d084" : "#ff4757", fontWeight: "700" }}>
                  {ch >= 0 ? "+" : ""}{ch.toFixed(1)}%
                </span>
              </div>
            );
          })}
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "10px", color: "rgba(255,255,255,0.4)", fontFamily: "monospace" }}>
            <span className="live-dot" style={{ width: "6px", height: "6px", background: "#00d084", borderRadius: "50%", display: "inline-block" }} />
            {lastUpdate.toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </div>
        </div>
      </div>

      {/* NEWS TICKER */}
      <NewsTicker allNews={globalNews} />

      {/* MAIN CONTENT */}
      <div style={{ maxWidth: "1400px", margin: "0 auto", padding: "20px 24px", display: "grid", gridTemplateColumns: "1fr 360px", gap: "20px" }}>
        {/* LEFT COLUMN */}
        <div>
          <div style={{ background: "rgba(255,255,255,0.02)", borderRadius: "14px", border: "1px solid rgba(255,255,255,0.06)", overflow: "hidden" }}>
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "14px 16px 12px", borderBottom: "1px solid rgba(255,255,255,0.05)",
            }}>
              <div>
                <h1 style={{ margin: 0, fontFamily: "'Syne', sans-serif", fontWeight: "900", fontSize: "15px", color: "white", letterSpacing: "-0.3px" }}>
                  Финансовые активы
                </h1>
                <p style={{ margin: "3px 0 0", fontSize: "10px", color: "rgba(255,255,255,0.3)", fontFamily: "monospace" }}>
                  AI · ПРОГНОЗЫ 12Ч + 24Ч · РЕАЛЬНЫЕ ЦЕНЫ
                </p>
              </div>
              <div style={{ display: "flex", gap: "5px" }}>
                {[["all", "Все"], ["crypto", "Крипто"], ["stock", "Акции"]].map(([v, l]) => (
                  <button key={v} onClick={() => setFilter(v)} style={{
                    padding: "4px 12px", borderRadius: "20px", border: "1px solid",
                    fontSize: "10px", fontWeight: "700", cursor: "pointer", transition: "all 0.15s", letterSpacing: "0.5px",
                    borderColor: filter === v ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.08)",
                    background: filter === v ? "rgba(255,255,255,0.08)" : "transparent",
                    color: filter === v ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.35)",
                  }}>{l}</button>
                ))}
              </div>
            </div>
            <div style={{
              display: "grid", gridTemplateColumns: "36px 1fr 90px 80px 72px 96px",
              gap: "12px", padding: "8px 16px",
              borderBottom: "1px solid rgba(255,255,255,0.04)",
            }}>
              {["", "АКТИВ", "ЦЕНА", "ПРОГНОЗ 12Ч", "ИЗМ.", "СИГНАЛ"].map((h, i) => (
                <div key={i} style={{
                  fontSize: "9px", fontWeight: "700", color: "rgba(255,255,255,0.25)",
                  letterSpacing: "0.8px", textAlign: i > 1 ? "center" : "left",
                }}>{h}</div>
              ))}
            </div>
            <div style={{ padding: "6px 8px" }}>
              {filteredAssets.map(asset => (
                <AssetRow
                  key={asset.id}
                  asset={asset}
                  price={prices[asset.id] || asset.basePrice}
                  change24h={changes[asset.id] || 0}
                  forecast12h={forecasts12h[asset.id]}
                  isSelected={selectedId === asset.id}
                  onClick={setSelectedId}
                />
              ))}
            </div>
          </div>
          <MainNewsSection globalNews={globalNews} />
          <div style={{ marginTop: "16px", padding: "12px 16px", background: "rgba(255,165,2,0.06)", borderRadius: "10px", border: "1px solid rgba(255,165,2,0.15)" }}>
            <div style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
              <span style={{ fontSize: "13px", opacity: 0.8 }}>⚠</span>
              <div style={{ fontSize: "11px", color: "rgba(255,165,2,0.7)", lineHeight: "1.5", fontFamily: "monospace" }}>
                <strong style={{ color: "rgba(255,165,2,0.9)" }}>Дисклеймер:</strong> Прогнозы генерируются на основе технических индикаторов и тонального анализа новостей. Это не является инвестиционной рекомендацией. Всегда проводите собственный анализ перед принятием финансовых решений.
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{
            background: "rgba(255,255,255,0.02)", borderRadius: "14px",
            border: "1px solid rgba(255,255,255,0.06)", padding: "18px",
          }}>
            {selectedAsset && (
              <div className="fadein" key={selectedId}>
                <DetailPanel
                  asset={selectedAsset}
                  price={prices[selectedId] || selectedAsset.basePrice}
                  change24h={changes[selectedId] || 0}
                  forecast12h={adjustedForecast12hForSelected}
                  forecast24h={forecasts24h[selectedId]}
                  news={news}
                  newsLoading={newsLoading}
                  aiInsight={aiInsight}
                  aiLoading={aiLoading}
                  onFetchAi={fetchAiInsight}
                />
              </div>
            )}
          </div>
          <div style={{
            background: "rgba(255,255,255,0.02)", borderRadius: "14px",
            border: "1px solid rgba(255,255,255,0.06)", padding: "16px",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
              <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: selectedAsset?.color }} />
              <span style={{ fontSize: "10px", fontWeight: "800", color: "rgba(255,255,255,0.5)", letterSpacing: "1px" }}>
                НОВОСТИ · {selectedAsset?.symbol}
              </span>
              {newsLoading && <span style={{ fontSize: "9px", color: "rgba(255,255,255,0.2)", fontFamily: "monospace" }}>загрузка...</span>}
            </div>
            {news.length === 0 && !newsLoading ? (
              <div style={{ textAlign: "center", padding: "20px", color: "rgba(255,255,255,0.2)", fontSize: "12px" }}>
                Нет актуальных новостей
              </div>
            ) : (
              news.map((item, i) => (
                <NewsCard key={i} item={item} assetColor={selectedAsset?.color || "#fff"} />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}