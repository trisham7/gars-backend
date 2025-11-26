// server.js - Render compatible version
const express = require('express');
const admin = require('firebase-admin');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize Firebase Admin from environment variable
try {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    databaseURL: "https://icrs-7.firebaseio.com"
  });
  
  console.log('✅ Firebase initialized successfully');
} catch (error) {
  console.log('⚠️  Firebase not configured - running in test mode');
}

const db = admin.firestore();

// ======= API ROUTES =======

// Health check endpoint
app.get('/', (req, res) => {
  res.json({ 
    message: '🚗 GARS Backend API is running!',
    version: '1.0.0',
    status: admin.apps.length > 0 ? 'Firebase Connected' : 'Test Mode',
    endpoints: {
      health: 'GET /health',
      hardwareAlert: 'POST /api/hardware/alert',
      alerts: 'GET /api/alerts'
    }
  });
});

// Health endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    firebase: admin.apps.length > 0 ? 'connected' : 'test-mode',
    timestamp: new Date().toISOString(),
    service: 'GARS Backend API'
  });
});

// ======= HARDWARE API ENDPOINT =======
app.post('/api/hardware/alert', async (req, res) => {
  console.log('🚨 Received hardware alert:', req.body);
  
  try {
    const { deviceId, location, impactData, passengerCount } = req.body;
    
    // Validate required fields
    if (!deviceId || !location || !impactData) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: deviceId, location, impactData'
      });
    }
    
    // If Firebase is not connected, return test response
    if (admin.apps.length === 0) {
      return res.json({
        success: true,
        alertId: 'TEST_' + Date.now(),
        message: 'Alert received (Test Mode - Firebase not configured)',
        severity: 'high',
        mode: 'test'
      });
    }
    
    // Calculate impact severity
    const severity = calculateSeverity(impactData.gForce);
    
    // Create alert document
    const alertData = {
      deviceId,
      location,
      impactSeverity: severity,
      impactData: {
        gForce: impactData.gForce,
        duration: impactData.duration || 0
      },
      passengerCount: passengerCount || 1,
      status: 'triggered',
      source: 'hardware',
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      receivedAt: new Date().toISOString()
    };
    
    // Save to Firestore
    const alertRef = await db.collection('alerts').add(alertData);
    
    console.log(`✅ Alert created: ${alertRef.id} from device: ${deviceId}`);
    
    res.status(201).json({
      success: true,
      alertId: alertRef.id,
      message: 'Alert received and processed successfully',
      severity: severity
    });
    
  } catch (error) {
    console.error('❌ Error processing hardware alert:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error: ' + error.message
    });
  }
});

// ======= GET ALERTS ENDPOINT =======
app.get('/api/alerts', async (req, res) => {
  try {
    // If Firebase is not connected, return test data
    if (admin.apps.length === 0) {
      return res.json({
        success: true,
        count: 0,
        alerts: [],
        mode: 'test',
        message: 'Firebase not configured - running in test mode'
      });
    }
    
    const snapshot = await db.collection('alerts')
      .orderBy('timestamp', 'desc')
      .limit(50)
      .get();
    
    const alerts = [];
    snapshot.forEach(doc => {
      alerts.push({
        id: doc.id,
        ...doc.data()
      });
    });
    
    res.json({
      success: true,
      count: alerts.length,
      alerts: alerts
    });
    
  } catch (error) {
    console.error('❌ Error fetching alerts:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch alerts'
    });
  }
});

// ======= HELPER FUNCTIONS =======
function calculateSeverity(gForce) {
  if (gForce >= 8) return 'high';
  if (gForce >= 5) return 'medium';
  return 'low';
}

// ======= START SERVER =======
app.listen(PORT, () => {
  console.log(`🚀 GARS Backend Server running on port ${PORT}`);
  console.log(`📍 Health check: http://localhost:${PORT}/health`);
  console.log(`📍 Firebase: ${admin.apps.length > 0 ? 'Connected' : 'Test Mode'}`);
});
