import axios from 'axios';
import 'dotenv/config';

const NEWS_API_KEY = process.env.NEWS_API_KEY; // Получите бесплатный ключ на newsapi.org
const NEWS_API_URL = 'https://newsapi.org/v2/everything';

// Сопоставление активов с поисковыми запросами
const assetQueries = {
  bitcoin: ['bitcoin', 'btc', 'криптовалюта'],
  ethereum: ['ethereum', 'eth'],
  solana: ['solana', 'sol'],
  bnb: ['bnb', 'binance coin'],
  xrp: ['xrp', 'ripple'],
  sber: ['сбербанк', 'sberbank'],
  gazprom: ['газпром', 'gazprom'],
  lukoil: ['лукойл', 'lukoil'],
  yandex: ['яндекс', 'yandex'],
  novatek: ['новатэк', 'novatek'],
};

// Простой тональный анализ
function analyzeImpact(title, description) {
  const text = `${title} ${description || ''}`.toLowerCase();
  const buyWords = /рост|выросла|прибыль|одобрил|позитив|увеличил|покупка|бычий|ETF|партнёрство|рекорд/i;
  const sellWords = /падение|снижение|убыток|запретил|штраф|медвежий|распродажа|кризис|потеря/i;
  if (buyWords.test(text)) return 'BUY';
  if (sellWords.test(text)) return 'SELL';
  return 'HOLD';
}

// Получение новостей для конкретного актива (для правой панели)
export async function fetchAssetNews(assetId) {
  if (!NEWS_API_KEY) {
    console.warn('NEWS_API_KEY missing, returning mock news');
    return getMockNews(assetId);
  }
  const query = assetQueries[assetId]?.[0] || assetId;
  const url = `${NEWS_API_URL}?q=${encodeURIComponent(query)}&language=ru&sortBy=publishedAt&pageSize=5&apiKey=${NEWS_API_KEY}`;
  try {
    const response = await axios.get(url);
    const articles = response.data.articles;
    return articles.slice(0, 4).map(article => ({
      title: article.title,
      source: article.source.name,
      time: timeAgo(article.publishedAt),
      impact: analyzeImpact(article.title, article.description),
      signalShift: null, // для простоты не генерируем, можно добавить логику
    }));
  } catch (err) {
    console.error('NewsAPI error:', err.message);
    return getMockNews(assetId);
  }
}

// Глобальные новости (для тикера и ленты)
export async function fetchGlobalNews() {
  if (!NEWS_API_KEY) return getMockGlobalNews();
  const url = `${NEWS_API_URL}?q=финансы OR криптовалюта OR акции OR биткоин OR сбербанк&language=ru&sortBy=publishedAt&pageSize=12&apiKey=${NEWS_API_KEY}`;
  try {
    const response = await axios.get(url);
    return response.data.articles.map(article => ({
      title: article.title,
      source: article.source.name,
      time: timeAgo(article.publishedAt),
      impact: analyzeImpact(article.title, article.description),
    }));
  } catch (err) {
    return getMockGlobalNews();
  }
}

function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr)) / 60000;
  if (diff < 1) return 'только что';
  if (diff < 60) return `${Math.floor(diff)} мин`;
  if (diff < 120) return '1 ч';
  return `${Math.floor(diff / 60)} ч`;
}

// Мок-данные на случай отсутствия ключа (реалистичные заголовки)
function getMockNews(assetId) {
  const mockMap = {
    bitcoin: [{ title: 'Bitcoin превысил $70,000 на фоне притока ETF', source: 'CoinDesk', impact: 'BUY' }],
    sber: [{ title: 'Сбербанк отчитался о рекордной прибыли', source: 'Интерфакс', impact: 'BUY' }],
  };
  const fallback = { title: `Новости по ${assetId} временно недоступны`, source: 'API', impact: 'HOLD' };
  return (mockMap[assetId] || [fallback]).map(n => ({ ...n, time: '5 мин' }));
}

function getMockGlobalNews() {
  return [
    { title: 'ФРС сохранила ставку, рынки ждут сигналов', source: 'Reuters', impact: 'HOLD', time: '15 мин' },
    { title: 'Цены на нефть выросли на новостях о снижении запасов', source: 'Bloomberg', impact: 'BUY', time: '32 мин' },
  ];
}