const express = require('express');
const cors = require('cors');
const axios = require('axios');
const multer = require('multer');
const FormData = require('form-data');
const fs = require('fs');
const csv = require('csv-parser');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ dest: 'uploads/' });

// ------------------------
// Health Check
// ------------------------
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ------------------------
// Advisory Endpoint
// ------------------------
app.post('/api/advisory', (req, res) => {
  const { crop, lat, lon } = req.body;
  res.json({
    recommendations: [`Advisory for ${crop}`, "Use balanced fertilizer"],
    location: { lat, lon },
    confidence: 0.8,
  });
});

// ------------------------
// ML Prediction Endpoint
// ------------------------
app.post('/api/upload-image', upload.single('file'), async (req, res) => {
  if (!req.file || !req.body.crop) {
    return res.status(400).json({ error: "Crop name or image missing" });
  }

  try {
    const filePath = req.file.path;
    const crop = req.body.crop.toString(); // Ensure crop is string

    const form = new FormData();
    form.append('file', fs.createReadStream(filePath));
    form.append('crop', crop);

    const response = await axios.post("http://127.0.0.1:8000/predict", form, {
      headers: {
        ...form.getHeaders(),
      },
      maxBodyLength: Infinity,
    });

    res.json(response.data);

    fs.unlinkSync(filePath); // cleanup temp file
  } catch (err) {
    console.error("Error forwarding to ML service:", err.message);
    res.status(500).json({ error: "ML service failed" });
  }
});

// ------------------------
// Market Price Endpoint
// ------------------------
app.get('/api/market-price', (req, res) => {
  const cropName = req.query.crop;
  if (!cropName) return res.status(400).json({ error: 'Crop name is required' });

  const normalize = (str) => str.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cropQuery = normalize(cropName);
  const results = [];

  fs.createReadStream('data/commodity_prices.csv')
    .pipe(csv())
    .on('data', (row) => {
      const commodity = normalize(row.Commodity || '');
      if (commodity.includes(cropQuery)) {
        results.push({
          state: row.State,
          district: row.District,
          market: row.Market,
          commodity: row.Commodity,
          variety: row.Variety,
          grade: row.Grade,
          arrival_date: row.Arrival_Date,
          min_price: row.Min_x0020_Price,
          max_price: row.Max_x0020_Price,
          modal_price: row.Modal_x0020_Price
        });
      }
    })
    .on('end', () => {
      if (results.length === 0) {
        return res.status(404).json({ error: `No market price data found for "${cropName}"` });
      }
      results.sort((a, b) => {
        const dateA = new Date(a.arrival_date.split('/').reverse().join('-'));
        const dateB = new Date(b.arrival_date.split('/').reverse().join('-'));
        return dateB - dateA;
      });
      res.json({ records: results });
    })
    .on('error', (err) => {
      console.error('CSV Read Error:', err.message);
      res.status(500).json({ error: 'Failed to read market price data' });
    });
});

// ------------------------
// Soil Default Endpoint
// ------------------------
const soilDatabase = {
  "Bengaluru Urban": {
    Wheat: {
      pH: 6.8,
      nitrogen: "medium",
      phosphorus: "low",
      potassium: "medium",
      fertilizer: [
        "Apply 50 kg N/ha using Urea",
        "Apply 20 kg P2O5/ha using SSP",
        "Apply 30 kg K2O/ha using MOP"
      ]
    }
  }
};

app.post('/api/soil-default', (req, res) => {
  const { crop, location } = req.body;

  if (!crop || !location || !location.district) {
    return res.status(400).json({ error: "Crop and location required" });
  }

  const districtData = soilDatabase[location.district];
  if (!districtData || !districtData[crop]) {
    return res.status(404).json({ error: "No data found for this crop/location" });
  }

  const data = districtData[crop];

  res.json({
    crop,
    location,
    soil_estimate: {
      pH: data.pH,
      nitrogen: data.nitrogen,
      phosphorus: data.phosphorus,
      potassium: data.potassium
    },
    fertilizer_recommendation: data.fertilizer
  });
});

// ------------------------
// Weather Endpoint
// ------------------------
const OPENWEATHER_KEY = process.env.OPENWEATHER_KEY;

app.post('/api/weather', async (req, res) => {
  const { lat, lon } = req.body;

  if (!lat || !lon) {
    return res.status(400).json({ error: "Location missing" });
  }

  try {
    const response = await axios.get(
      `https://api.openweathermap.org/data/2.5/weather`,
      {
        params: {
          lat,
          lon,
          units: "metric",
          appid: OPENWEATHER_KEY,
        },
      }
    );

    res.json(response.data);
  } catch (err) {
    console.error("Weather API error:", err.message);
    res.status(500).json({ error: "Weather API failed" });
  }
});

// ------------------------
// Start Server
// ------------------------
app.listen(3001, () => console.log('Backend running on http://localhost:3001'));
