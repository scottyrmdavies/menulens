import React, { useState, useEffect, useRef } from 'react';
import { Shield, Leaf, Dumbbell, Globe, Camera, CheckCircle, X, MapPin, Clock, Users, Settings, Save } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { CLIENT_MAX_IMAGE_BASE64_CHARS } from '../shared/limits.js';

function frameToCanvas(video, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToJpeg(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result ?? '');
      const comma = value.indexOf(',');
      resolve(comma === -1 ? value : value.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error('Could not read the photo. Try again.'));
    reader.readAsDataURL(blob);
  });
}

// Vercel Hobby drops request bodies over 4.5 MB before the scan function
// runs. Shrink the frame until the JPEG fits, starting from a size that
// still keeps menu type readable.
async function compressedJpegBase64(video) {
  let maxEdge = 2000;
  let quality = 0.85;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const canvas = frameToCanvas(video, maxEdge);
    if (!canvas) throw new Error('Could not read the photo. Try again.');
    const blob = await canvasToJpeg(canvas, quality);
    if (!blob) throw new Error('Could not read the photo. Try again.');
    const base64 = await blobToBase64(blob);
    if (base64.length <= CLIENT_MAX_IMAGE_BASE64_CHARS) return base64;
    if (quality > 0.55) {
      quality = Math.round((quality - 0.1) * 100) / 100;
    } else if (maxEdge > 800) {
      maxEdge = Math.round(maxEdge * 0.75);
    } else {
      break;
    }
  }
  throw new Error('That photo is too large to scan. Move closer and try again.');
}

const FREE_SCANS_PER_DAY = 3;
const CHECKOUT_URL = import.meta.env.VITE_CHECKOUT_URL || '';
const todayKey = () => new Date().toISOString().slice(0, 10);
const isUnlocked = () => localStorage.getItem('menulens-unlock') === '1';
const scansUsedToday = () => {
  try {
    const d = JSON.parse(localStorage.getItem('menulens-scans') || '{}');
    return d.day === todayKey() ? d.n || 0 : 0;
  } catch { return 0; }
};
const recordScan = () =>
  localStorage.setItem('menulens-scans', JSON.stringify({ day: todayKey(), n: scansUsedToday() + 1 }));

function App() {
  const [showPaywall, setShowPaywall] = useState(false);
  const [unlockCode, setUnlockCode] = useState('');
  const [unlockError, setUnlockError] = useState(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [showCamera, setShowCamera] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [results, setResults] = useState(null);
  const [showTravelModal, setShowTravelModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [userPreferences, setUserPreferences] = useState({
    dietaryRestrictions: [],
    allergens: [],
    cuisinePreferences: []
  });
  const [cameraStream, setCameraStream] = useState(null);
  const [cameraError, setCameraError] = useState(null);
  const [scanError, setScanError] = useState(null);
  const videoRef = useRef(null);

  const dietaryOptions = [
    { id: 'vegetarian', label: 'Vegetarian', icon: '🥬' },
    { id: 'vegan', label: 'Vegan', icon: '🌱' },
    { id: 'gluten-free', label: 'Gluten-Free', icon: '🌾' },
    { id: 'dairy-free', label: 'Dairy-Free', icon: '🥛' },
    { id: 'nut-free', label: 'Nut-Free', icon: '🥜' },
    { id: 'low-carb', label: 'Low-Carb', icon: '🥩' },
    { id: 'keto', label: 'Keto', icon: '🥑' },
    { id: 'halal', label: 'Halal', icon: '☪️' },
    { id: 'kosher', label: 'Kosher', icon: '✡️' }
  ];

  const allergenOptions = [
    'Peanuts', 'Tree Nuts', 'Milk', 'Eggs', 'Fish', 'Shellfish', 'Wheat', 'Soy', 'Sesame'
  ];

  const onboardingSteps = [
    {
      icon: Shield,
      title: "Welcome to MenuLens",
      description: "Your personal dietary assistant for safer dining out",
      color: "text-blue-800"
    },
    {
      icon: Leaf,
      title: "Scan Any Menu",
      description: "Use your camera to scan restaurant menus instantly",
      color: "text-green-800"
    },
    {
      icon: Dumbbell,
      title: "Get Instant Results",
      description: "Receive detailed analysis of allergens and dietary restrictions",
      color: "text-purple-800"
    }
  ];

  const handleNext = () => {
    if (currentStep < onboardingSteps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      setShowCamera(true);
    }
  };

  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setScanError('Camera is not ready yet. Wait a moment and try again.');
      return;
    }

    let imageBase64;
    try {
      imageBase64 = await compressedJpegBase64(video);
    } catch (error) {
      setScanError(error.message || 'Could not read the photo. Try again.');
      return;
    }

    if (!isUnlocked() && scansUsedToday() >= FREE_SCANS_PER_DAY) {
      setShowPaywall(true);
      return;
    }
    setScanError(null);
    setResults(null);
    setAnalyzing(true);
    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType: 'image/jpeg',
          preferences: userPreferences,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const message = typeof payload?.error === 'string' ? payload.error : '';
        if (response.status === 413) {
          setScanError(message || 'That photo is too large to scan. Move closer and try again.');
          return;
        }
        setScanError(message || 'Menu scan failed. Try another photo.');
        return;
      }
      recordScan();
      setResults({
        safeItems: Array.isArray(payload?.safeItems) ? payload.safeItems : [],
        riskyItems: Array.isArray(payload?.riskyItems) ? payload.riskyItems : [],
        allergens: Array.isArray(payload?.allergens) ? payload.allergens : [],
      });
    } catch {
      setScanError('Could not reach the menu scanner. Check your connection and try again.');
    } finally {
      setAnalyzing(false);
    }
  };

  const submitUnlock = async () => {
    setUnlockError(null);
    try {
      const r = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: unlockCode.trim() }),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.valid) {
        localStorage.setItem('menulens-unlock', '1');
        setShowPaywall(false);
        setUnlockCode('');
      } else {
        setUnlockError('That code was not recognised. Check it and try again.');
      }
    } catch {
      setUnlockError('Could not check the code. Try again.');
    }
  };

  const startCamera = async () => {
    try {
      setCameraError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' } // Use back camera on mobile
      });
      setCameraStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (error) {
      console.error('Error accessing camera:', error);
      setCameraError('Camera access denied. Please allow camera permissions and try again.');
    }
  };

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      setCameraStream(null);
    }
  };

  const handleTravelMode = () => {
    setShowTravelModal(true);
  };

  const handleSettings = () => {
    setShowSettingsModal(true);
  };

  const toggleDietaryRestriction = (restriction) => {
    setUserPreferences(prev => ({
      ...prev,
      dietaryRestrictions: prev.dietaryRestrictions.includes(restriction)
        ? prev.dietaryRestrictions.filter(r => r !== restriction)
        : [...prev.dietaryRestrictions, restriction]
    }));
  };

  const toggleAllergen = (allergen) => {
    setUserPreferences(prev => ({
      ...prev,
      allergens: prev.allergens.includes(allergen)
        ? prev.allergens.filter(a => a !== allergen)
        : [...prev.allergens, allergen]
    }));
  };

  const saveSettings = () => {
    setShowSettingsModal(false);
    // Here you could save to localStorage or send to backend
    localStorage.setItem('menulens-preferences', JSON.stringify(userPreferences));
  };

  // Load saved preferences on mount
  useEffect(() => {
    const saved = localStorage.getItem('menulens-preferences');
    if (saved) {
      setUserPreferences(JSON.parse(saved));
    }
  }, []);

  useEffect(() => {
    if (showCamera && !cameraStream && !cameraError) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [showCamera]);

  useEffect(() => {
    const video = videoRef.current;
    if (video && cameraStream && video.srcObject !== cameraStream) {
      video.srcObject = cameraStream;
    }
  }, [cameraStream, analyzing, results, cameraError]);

  if (showCamera) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-100 to-indigo-200 p-4">
        <div className="max-w-md mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <button
                onClick={() => {
                  stopCamera();
                  setShowCamera(false);
                  setResults(null);
                  setCameraError(null);
                  setScanError(null);
                }}
                className="text-gray-600 hover:text-gray-800 transition-colors"
              >
                ← Back
              </button>
              <h1 className="text-2xl font-bold text-gray-900">MenuLens</h1>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleSettings}
                className="flex items-center gap-2 bg-gray-800 text-white px-4 py-2 rounded-lg hover:bg-gray-900 transition-colors shadow-md"
              >
                <Settings className="w-4 h-4" />
                Settings
              </button>
              <button
                onClick={handleTravelMode}
                className="flex items-center gap-2 bg-orange-700 text-white px-4 py-2 rounded-lg hover:bg-orange-800 transition-colors shadow-md"
              >
                <Globe className="w-4 h-4" />
                Travel
              </button>
            </div>
          </div>

          {/* Camera Interface */}
          <div className="bg-white rounded-2xl shadow-lg p-6 mb-6">
            <div className="aspect-square bg-gray-100 rounded-xl mb-4 flex items-center justify-center overflow-hidden">
              {analyzing ? (
                <div className="text-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
                  <p className="text-gray-800">Analyzing menu...</p>
                </div>
              ) : results ? (
                <div className="text-center text-green-600">
                  <CheckCircle className="w-16 h-16 mx-auto mb-2" />
                  <p className="font-semibold">Analysis Complete!</p>
                </div>
              ) : cameraError ? (
                <div className="text-center text-red-600 p-4">
                  <X className="w-16 h-16 mx-auto mb-2" />
                  <p className="text-sm">{cameraError}</p>
                  <button
                    onClick={startCamera}
                    className="mt-4 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    Try Again
                  </button>
                </div>
              ) : (
                <div className="w-full h-full relative">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  {!cameraStream && (
                    <div className="absolute inset-0 flex items-center justify-center bg-gray-100">
                      <div className="text-center text-gray-400">
                        <Camera className="w-16 h-16 mx-auto mb-2" />
                        <p className="text-gray-700">Initializing camera...</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {showPaywall && (
              <div className="mb-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-gray-900">
                <p className="font-semibold">You've used your {FREE_SCANS_PER_DAY} free scans today</p>
                <p className="text-sm mt-1">Unlock unlimited menu scans for allergen and diet checks. One payment, no subscription.</p>
                {CHECKOUT_URL && (
                  <a href={CHECKOUT_URL} target="_blank" rel="noopener noreferrer"
                    className="mt-3 block w-full text-center bg-blue-800 text-white py-3 rounded-xl font-semibold hover:bg-blue-900">
                    Unlock unlimited scans
                  </a>
                )}
                <div className="mt-3 flex gap-2">
                  <input value={unlockCode} onChange={(e) => setUnlockCode(e.target.value)}
                    placeholder="Already paid? Enter your code"
                    className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900" />
                  <button onClick={submitUnlock} className="rounded-lg bg-gray-800 text-white px-4 text-sm font-semibold">Unlock</button>
                </div>
                {unlockError && <p className="mt-2 text-sm text-red-700">{unlockError}</p>}
                <p className="mt-2 text-xs text-gray-600">Free scans reset tomorrow.</p>
              </div>
            )}

            {scanError && !analyzing && (
              <p className="mb-3 text-sm text-red-700 bg-red-50 rounded-lg p-3">{scanError}</p>
            )}

            {!results && !analyzing && !cameraError && (
              <div className="space-y-3">
                {!cameraStream ? (
                  <button
                    onClick={startCamera}
                    className="w-full bg-blue-800 text-white py-3 rounded-xl font-semibold hover:bg-blue-900 transition-colors shadow-lg"
                  >
                    Start Camera
                  </button>
                ) : (
                  <button
                    onClick={capturePhoto}
                    className="w-full bg-blue-800 text-white py-3 rounded-xl font-semibold hover:bg-blue-900 transition-colors shadow-lg"
                  >
                    Capture & Scan Menu
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Results */}
          {results && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              <p className="text-sm text-gray-700">
                Tags marked estimate are model guesses. A diet counts as confirmed only when the menu states it.
              </p>
              {/* Safe Items */}
              <div className="bg-white rounded-xl p-4 shadow-lg">
                <h3 className="font-semibold text-green-700 mb-3 flex items-center gap-2">
                  <CheckCircle className="w-5 h-5" />
                  Safe Options
                </h3>
                <div className="space-y-2">
                  {results.safeItems.length === 0 && (
                    <p className="text-sm text-gray-600">No dishes matched your saved preferences.</p>
                  )}
                  {results.safeItems.map((item, index) => (
                    <div key={index} className="flex items-center gap-3 p-2 bg-green-50 rounded-lg">
                      <CheckCircle className="w-4 h-4 text-green-600" />
                      <span className="text-sm">{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Risky Items */}
              <div className="bg-white rounded-xl p-4 shadow-lg">
                <h3 className="font-semibold text-red-700 mb-3 flex items-center gap-2">
                  <X className="w-5 h-5" />
                  Contains Allergens
                </h3>
                <div className="space-y-2">
                  {results.riskyItems.length === 0 && (
                    <p className="text-sm text-gray-600">No allergen conflicts in the dishes that were read.</p>
                  )}
                  {results.riskyItems.map((item, index) => (
                    <div key={index} className="flex items-center gap-3 p-2 bg-red-50 rounded-lg">
                      <X className="w-4 h-4 text-red-600" />
                      <span className="text-sm">{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Allergens Detected */}
              <div className="bg-white rounded-xl p-4 shadow-lg">
                <h3 className="font-semibold text-orange-700 mb-3">Allergens Detected</h3>
                <div className="flex flex-wrap gap-2">
                  {results.allergens.length === 0 && (
                    <p className="text-sm text-gray-600">None named on the menu text that was read.</p>
                  )}
                  {results.allergens.map((allergen, index) => (
                    <span key={index} className="bg-orange-100 text-orange-800 px-3 py-1 rounded-full text-sm">
                      {allergen}
                    </span>
                  ))}
                </div>
              </div>

              <button
                onClick={() => {
                  setResults(null);
                  setScanError(null);
                }}
                className="w-full bg-blue-800 text-white py-3 rounded-xl font-semibold hover:bg-blue-900 transition-colors shadow-lg"
              >
                Scan another menu
              </button>
            </motion.div>
          )}
        </div>

        {/* Settings Modal */}
        <AnimatePresence>
          {showSettingsModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
              onClick={() => setShowSettingsModal(false)}
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-2xl p-6 max-w-md w-full mx-4 max-h-[80vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-xl font-bold text-gray-900">Dietary Preferences</h3>
                  <button
                    onClick={() => setShowSettingsModal(false)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>

                {/* Dietary Restrictions */}
                <div className="mb-6">
                  <h4 className="font-semibold text-gray-800 mb-3">Dietary Restrictions</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {dietaryOptions.map((option) => (
                      <button
                        key={option.id}
                        onClick={() => toggleDietaryRestriction(option.id)}
                        className={`p-3 rounded-lg border-2 text-left transition-colors ${
                          userPreferences.dietaryRestrictions.includes(option.id)
                            ? 'border-blue-500 bg-blue-50 text-blue-900'
                            : 'border-gray-300 bg-gray-100 text-gray-900 hover:border-gray-400 hover:bg-gray-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-lg">{option.icon}</span>
                          <span className="text-sm font-medium">{option.label}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Allergens */}
                <div className="mb-6">
                  <h4 className="font-semibold text-gray-800 mb-3">Allergen Alerts</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {allergenOptions.map((allergen) => (
                      <button
                        key={allergen}
                        onClick={() => toggleAllergen(allergen)}
                        className={`p-3 rounded-lg border-2 text-left transition-colors ${
                          userPreferences.allergens.includes(allergen)
                            ? 'border-red-500 bg-red-50 text-red-900'
                            : 'border-gray-300 bg-gray-100 text-gray-900 hover:border-gray-400 hover:bg-gray-200'
                        }`}
                      >
                        <span className="text-sm font-medium">{allergen}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => setShowSettingsModal(false)}
                    className="flex-1 bg-gray-200 text-gray-800 py-3 rounded-xl font-semibold hover:bg-gray-300 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={saveSettings}
                    className="flex-1 bg-blue-700 text-white py-3 rounded-xl font-semibold hover:bg-blue-800 transition-colors flex items-center justify-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    Save Settings
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Travel Modal */}
        <AnimatePresence>
          {showTravelModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
              onClick={() => setShowTravelModal(false)}
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="text-center mb-6">
                  <Globe className="w-12 h-12 text-orange-500 mx-auto mb-4" />
                  <h3 className="text-xl font-bold text-gray-800 mb-2">Travel Mode</h3>
                  <p className="text-gray-800">Get personalized dining recommendations for your destination</p>
                </div>

                <div className="space-y-4 mb-6">
                  <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg">
                    <MapPin className="w-5 h-5 text-blue-600" />
                    <div>
                      <p className="font-medium text-gray-800">Local Cuisine</p>
                      <p className="text-sm text-gray-700">Authentic recommendations</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg">
                    <Clock className="w-5 h-5 text-green-600" />
                    <div>
                      <p className="font-medium text-gray-800">Opening Hours</p>
                      <p className="text-sm text-gray-700">Real-time availability</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 p-3 bg-purple-50 rounded-lg">
                    <Users className="w-5 h-5 text-purple-600" />
                    <div>
                      <p className="font-medium text-gray-800">Group Friendly</p>
                      <p className="text-sm text-gray-700">Perfect for families</p>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => setShowTravelModal(false)}
                    className="flex-1 bg-gray-200 text-gray-800 py-3 rounded-xl font-semibold hover:bg-gray-300 transition-colors"
                  >
                    Cancel
                  </button>
                  <button className="flex-1 bg-orange-700 text-white py-3 rounded-xl font-semibold hover:bg-orange-800 transition-colors">
                    Enable Travel Mode
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-100 to-indigo-200 flex items-center justify-center p-6">
      <div className="max-w-sm w-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.3 }}
            className="bg-white rounded-2xl shadow-lg p-8 text-center"
          >
            <div className={`w-16 h-16 ${onboardingSteps[currentStep].color} mx-auto mb-6 flex items-center justify-center`}>
              {React.createElement(onboardingSteps[currentStep].icon, { className: "w-8 h-8" })}
            </div>

            <h2 className="text-2xl font-bold text-gray-800 mb-4">
              {onboardingSteps[currentStep].title}
            </h2>

            <p className="text-gray-800 mb-8">
              {onboardingSteps[currentStep].description}
            </p>

            <div className="flex justify-center gap-2 mb-8">
              {onboardingSteps.map((_, index) => (
                <div
                  key={index}
                  className={`w-2 h-2 rounded-full transition-colors ${
                    index === currentStep ? 'bg-blue-600' : 'bg-gray-300'
                  }`}
                />
              ))}
            </div>

            <button
              onClick={handleNext}
              className="w-full bg-blue-800 text-white py-3 rounded-xl font-semibold hover:bg-blue-900 transition-colors shadow-lg"
            >
              {currentStep === onboardingSteps.length - 1 ? 'Get Started' : 'Next'}
            </button>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

export default App;