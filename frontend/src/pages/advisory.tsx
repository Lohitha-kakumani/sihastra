"use client";
import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import i18n from "../i18n";

interface CropAdvisory {
  region: string;
  soilType: string;
  recommendedCrops: string[];
}

interface Location {
  lat: number;
  lon: number;
}

export default function Advisory() {
  const { t } = useTranslation("common");

  // Language
  const [currentLang, setCurrentLang] = useState(i18n.language);
  useEffect(() => {
    const handleChange = (lng: string) => setCurrentLang(lng);
    i18n.on("languageChanged", handleChange);
    return () => i18n.off("languageChanged", handleChange);
  }, []);
  const changeLanguage = (lng: string) => i18n.changeLanguage(lng);

  // Crop input + file + prediction
  const [inputCrop, setInputCrop] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [predictedCrop, setPredictedCrop] = useState("");
  const [prediction, setPrediction] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Voice input
  const [listening, setListening] = useState(false);
  const handleVoiceInput = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert(t("speechRecognitionNotSupported"));
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = currentLang === "hi" ? "hi-IN" : "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.start();
    setListening(true);

    recognition.onresult = (event: any) => {
      const spokenText = event.results[0][0].transcript;
      setInputCrop(spokenText);
    };

    recognition.onend = () => setListening(false);
    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setListening(false);
    };
  };

  // Voice output
  const speakPrediction = (text: string) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = currentLang === "hi" ? "hi-IN" : "en-US";
    window.speechSynthesis.speak(utterance);
  };

  // Location
  const [location, setLocation] = useState<Location | null>(null);
  const getLocation = () => {
    if (!navigator.geolocation) {
      alert(t("geolocationNotSupported") || "Geolocation is not supported.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
        alert(
          `Location obtained: ${position.coords.latitude}, ${position.coords.longitude}`
        );
      },
      (err) => {
        console.error(err);
        alert("Unable to retrieve your location.");
      }
    );
  };

  // Crop Advisory
  const [cropAdvisory, setCropAdvisory] = useState<CropAdvisory | null>(null);
  const fetchCropAdvisory = async () => {
  if (!location || !inputCrop) return alert("Enter crop and get location first");

  try {
    const res = await fetch("http://localhost:3001/api/advisory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        crop: inputCrop,
        lat: location.lat,
        lon: location.lon
      }),
    });

    if (!res.ok) throw new Error("Failed to fetch crop advisory");

    const data = await res.json();
    console.log("Crop Advisory:", data);

    // Display data
    setCropAdvisory({
      region: `Lat: ${location.lat}, Lon: ${location.lon}`,
      soilType: "Unknown", // optional placeholder
      recommendedCrops: data.recommendations
    });

    // Speak recommendation
    const speakText = `Recommended crops: ${data.recommendations.join(", ")}`;
    speakPrediction(speakText);

  } catch (err) {
    console.error(err);
    alert("Failed to fetch crop advisory");
  }
};


  // Weather + Alerts
  const [weather, setWeather] = useState<any>(null);
  const fetchWeather = async () => {
    if (!location) return alert("Please get location first");
    try {
      const res = await fetch("http://localhost:3001/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(location),
      });
      const data = await res.json();
      setWeather(data);
    } catch (err) {
      console.error(err);
      alert("Failed to fetch weather data");
    }
  };

  const generateAlerts = () => {
    if (!weather) return [];
    const alerts: string[] = [];
    if (weather.main.temp < 0) alerts.push(t("frostAlert") || "Frost alert!");
    if ((weather.rain?.["1h"] || 0) > 20 || (weather.rain?.["3h"] || 0) > 20)
      alerts.push(t("heavyRainAlert") || "Heavy rainfall alert!");
    if (weather.main.humidity > 80)
      alerts.push(t("highHumidityAlert") || "High humidity alert!");
    return alerts;
  };

  // Market price
  const [marketPrice, setMarketPrice] = useState<any>(null);
  const fetchMarketPrice = async () => {
    if (!inputCrop) return alert("Enter crop name first");
    try {
      const res = await fetch(
        `http://localhost:3001/api/market-price?crop=${inputCrop}`
      );
      if (!res.ok) {
        setMarketPrice(null);
        return;
      }
      const data = await res.json();
      setMarketPrice(data);
    } catch (err) {
      console.error("Market price fetch error:", err);
      alert("Failed to fetch market price");
    }
  };

  // Form submission (crop disease prediction)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCrop || !file) {
      alert(t("alertEnterCropAndImage"));
      return;
    }

    setLoading(true);
    setPrediction(null);

    const formData = new FormData();
    formData.append("crop", inputCrop);
    formData.append("file", file);

    try {
      const res = await fetch("http://localhost:3001/api/upload-image", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      const data = await res.json();
      setPrediction(data);
      setPredictedCrop(data.disease);

      const speakText = `${t("disease")}: ${data.disease}. ${t(
        "confidence"
      )}: ${data.confidence}. ${t("notes")}: ${data.notes}`;
      speakPrediction(speakText);
    } catch (err) {
      console.error(err);
      alert(t("alertPredictionError"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div key={currentLang} style={{ padding: "20px", fontFamily: "sans-serif" }}>
      {/* Language Buttons */}
      <div style={{ marginBottom: "20px" }}>
        <button onClick={() => changeLanguage("en")}>English</button>
        <button onClick={() => changeLanguage("hi")}>हिंदी</button>
      </div>

      <h1>{t("title")}</h1>

      {/* Crop Form */}
      <form onSubmit={handleSubmit} style={{ marginBottom: "20px" }}>
        <div style={{ marginBottom: "10px" }}>
          <label>
            {t("cropName")}:{" "}
            <input
              type="text"
              value={inputCrop}
              onChange={(e) => setInputCrop(e.target.value)}
              placeholder={t("cropNamePlaceholder")}
            />
            <button type="button" onClick={handleVoiceInput}>
              {listening ? t("listening") : "🎤"}
            </button>
          </label>
        </div>

        <div style={{ marginBottom: "10px" }}>
          <label>
            {t("uploadImage")}:{" "}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
        </div>

        <button type="submit" disabled={loading}>
          {loading ? t("predicting") : t("uploadButton")}
        </button>
      </form>

      {/* Market Price */}
      <div style={{ marginBottom: "20px" }}>
        <button type="button" onClick={fetchMarketPrice}>
          {t("checkMarketPrice") || "Check Market Price"}
        </button>
        {marketPrice && marketPrice.records?.length > 0 ? (
          <div
            style={{
              marginTop: "10px",
              border: "1px solid green",
              padding: "10px",
              borderRadius: "5px",
            }}
          >
            <p><strong>Crop:</strong> {marketPrice.records[0].commodity}</p>
            <p><strong>Market:</strong> {marketPrice.records[0].market}</p>
            <p><strong>Price:</strong> ₹{marketPrice.records[0].modal_price} per quintal</p>
            <p><strong>Date:</strong> {marketPrice.records[0].arrival_date}</p>
          </div>
        ) : (
          <p>No market price data found for "{inputCrop}"</p>
        )}
      </div>

      {/* Location + Crop Advisory */}
      <div style={{ marginBottom: "20px" }}>
        <button type="button" onClick={getLocation}>
          {t("getLocation") || "Get Current Location"}
        </button>
        {location && (
          <p>
            {t("latitude")}: {location.lat}, {t("longitude")}: {location.lon}
          </p>
        )}
        <button type="button" onClick={fetchCropAdvisory} disabled={!location}>
          {t("getCropAdvisory") || "Get Crop Advisory"}
        </button>
        {cropAdvisory && (
          <div
            style={{
              border: "1px solid blue",
              padding: "10px",
              borderRadius: "5px",
              marginTop: "10px",
            }}
          >
            <p><strong>Region:</strong> {cropAdvisory.region}</p>
            <p><strong>Soil Type:</strong> {cropAdvisory.soilType}</p>
            <p><strong>Recommended Crops:</strong> {cropAdvisory.recommendedCrops.join(", ")}</p>
          </div>
        )}
      </div>

      {/* Weather */}
      <div style={{ marginBottom: "20px" }}>
        <button type="button" onClick={fetchWeather}>
          {t("checkWeather") || "Check Weather"}
        </button>
        {weather && (
          <p>
            {t("temperature")}: {weather.main.temp}°C, {t("humidity")}: {weather.main.humidity}%, {t("condition")}: {weather.weather[0].description}
          </p>
        )}
      </div>

      {/* Weather Alerts */}
      {weather && generateAlerts().length > 0 && (
        <div
          style={{
            border: "1px solid red",
            padding: "10px",
            borderRadius: "5px",
            marginTop: "10px",
          }}
        >
          <h3>{t("alerts") || "Alerts:"}</h3>
          <ul>
            {generateAlerts().map((alert, idx) => (
              <li key={idx}>{alert}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Prediction result */}
      {prediction && (
        <div
          style={{
            border: "1px solid #ccc",
            padding: "15px",
            borderRadius: "8px",
            maxWidth: "400px",
          }}
        >
          <h2>{t("predictionResult")}</h2>
          <p><strong>{t("disease")}:</strong> {prediction.disease}</p>
          <p><strong>{t("confidence")}:</strong> {prediction.confidence}</p>
          <p><strong>{t("notes")}:</strong> {prediction.notes}</p>
          <p><strong>{t("predictedCrop") || "Predicted Crop"}:</strong> {predictedCrop}</p>
        </div>
      )}
    </div>
  );
}
