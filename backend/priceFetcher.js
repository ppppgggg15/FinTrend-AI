import axios from 'axios';
import WebSocket from 'ws';

// Список активов (копия из фронтенда, но можно импортировать общий файл)
const ASSETS = [
  { id: "bitcoin", symbol: "BTC", type: "crypto", currency: "USD", binancePair: "btcusdt" },
  { id: "ethereum", symbol: "ETH", type: "crypto", currency: "USD", binancePair: "ethusdt" },
  { id: "solana", symbol: "SOL", type: "crypto", currency: "USD", binancePair: "solusdt" },
  { id: "bnb", symbol: "BNB", type: "crypto", currency: "USD", binancePair: "bnbusdt" },
  { id: "xrp", symbol: "XRP", type: "crypto", currency: "USD", binancePair: "xrpusdt" },
  { id: "sber", symbol: "SBER", type: "stock", currency: "RUB", moexCode: "SBER" },
  { id: "gazprom", symbol: "GAZP", type: "stock", currency: "RUB", moexCode: "GAZP" },
  { id: "lukoil", symbol: "LKOH", type: "stock", currency: "RUB", moexCode: "LKOH" },
  { id: "yandex", symbol: "YNDX", type: "stock", currency: "RUB", moexCode: "YNDX" },
  { id: "novatek", symbol: "NVTK", type: "stock", currency: "RUB", moexCode: "NVTK" },
];

let currentPrices = {};

// Функция обновления цен через MOEX (для акций)
async function fetchMoexPrices() {
  const codes = ASSETS.filter(a => a.type === 'stock').map(a => a.moexCode).join(',');
  const url = `https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQBR/securities.json?securities=${codes}`;
  try {
    const res = await axios.get(url);
    const data = res.data;
    const marketdata = data.marketdata.data;
    for (const row of marketdata) {
      const code = row[0];
      const lastPrice = row[12]; // LAST
      const asset = ASSETS.find(a => a.moexCode === code);
      if (asset && lastPrice) {
        currentPrices[asset.id] = lastPrice;
      }
    }
  } catch (err) {
    console.error('MOEX fetch error:', err.message);
  }
}

// Запуск Binance WebSocket для криптовалют
function startBinanceStream(callback) {
  const pairs = ASSETS.filter(a => a.type === 'crypto').map(a => a.binancePair);
  const streamUrl = `wss://stream.binance.com:9443/stream?streams=${pairs.map(p => `${p}@trade`).join('/')}`;
  const ws = new WebSocket(streamUrl);
  ws.on('message', (data) => {
    const msg = JSON.parse(data);
    const streamName = msg.stream;
    const pair = streamName.split('@')[0];
    const price = parseFloat(msg.data.p);
    const asset = ASSETS.find(a => a.binancePair === pair);
    if (asset) {
      currentPrices[asset.id] = price;
      callback && callback(asset.id, price);
    }
  });
  ws.on('error', (err) => console.error('Binance WS error:', err));
}

// Периодический опрос MOEX (раз в 5 секунд)
function startMoexPolling(callback) {
  setInterval(async () => {
    await fetchMoexPrices();
    ASSETS.filter(a => a.type === 'stock').forEach(asset => {
      callback && callback(asset.id, currentPrices[asset.id]);
    });
  }, 5000);
}

// Запускаем оба источника и рассылаем через WebSocket
export function startPriceStreaming(wsServer) {
  let clients = [];

  wsServer.on('connection', (ws) => {
    clients.push(ws);
    ws.send(JSON.stringify({ type: 'prices', data: currentPrices }));
    ws.on('close', () => {
      clients = clients.filter(c => c !== ws);
    });
  });

  const broadcast = () => {
    const message = JSON.stringify({ type: 'prices', data: currentPrices });
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) client.send(message);
    });
  };

  // Получаем начальные цены
  fetchMoexPrices().then(() => broadcast());

  // Обновления от Binance (мгновенно)
  startBinanceStream((id, price) => broadcast());

  // Обновления от MOEX (каждые 5 сек)
  startMoexPolling(() => broadcast());
}

export function getCurrentPrices() {
  return currentPrices;
}