import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { startPriceStreaming, getCurrentPrices } from './priceFetcher.js';
import { fetchAssetNews, fetchGlobalNews } from './newsFetcher.js';

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// REST endpoints
app.get('/api/assets', (req, res) => {
  res.json(ASSETS);
});

app.get('/api/prices', (req, res) => {
  res.json(getCurrentPrices());
});

app.get('/api/news/asset/:assetId', async (req, res) => {
  const news = await fetchAssetNews(req.params.assetId);
  res.json(news);
});

app.get('/api/news/all', async (req, res) => {
  const news = await fetchGlobalNews();
  res.json(news);
});

// WebSocket server
const wsServer = new WebSocketServer({ port: 4001 });
startPriceStreaming(wsServer);

app.listen(PORT, () => {
  console.log(`REST API running on http://localhost:${PORT}`);
});