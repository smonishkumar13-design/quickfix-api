const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const mongoose = require('mongoose');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const morgan = require('morgan');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'CHANGE-THIS-IN-PRODUCTION-USE-STRONG-SECRET';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/quickfix-go';

// ==================== SECURITY & MIDDLEWARE ====================

// Security headers
app.use(helmet());

// Compression
app.use(compression());

// CORS - Update with your frontend domain
const allowedOrigins = process.env.CLIENT_URL ? 
  [process.env.CLIENT_URL, 'http://localhost:8080', 'http://localhost:3000'] :
  ['http://localhost:8080', 'http://localhost:3000'];

app.use(cors({
    origin: function(origin, callback) {
        if (!origin || allowedOrigins.indexOf(origin) !== -1) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true
}));

// Body parser
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging
if (process.env.NODE_ENV === 'production') {
    app.use(morgan('combined'));
} else {
    app.use(morgan('dev'));
}

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: 'Too many requests from this IP, please try again later.'
});

app.use('/api/', limiter);

// Strict rate limiting for auth endpoints
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: 'Too many login attempts, please try again later.'
});

// ==================== DATABASE CONNECTION ====================

mongoose.connect(MONGODB_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
})
.then(() => {
    console.log('✅ Connected to MongoDB');
})
.catch((err) => {
    console.error('❌ MongoDB connection error:', err);
    if (process.env.NODE_ENV === 'production') {
        process.exit(1);
    }
});

// ==================== DATABASE MODELS ====================

// User Model
const UserSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, enum: ['customer', 'shop', 'delivery', 'admin'], required: true },
    phone: String,
    address: String,
    subscription: { type: String, default: 'none' },
    active: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', UserSchema);

// Service Model
const ServiceSchema = new mongoose.Schema({
    name: { type: String, required: true },
    device: String,
    price: { type: Number, required: true },
    duration: Number,
    description: String,
    category: String,
    shopId: String,
    rating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now }
});

const Service = mongoose.model('Service', ServiceSchema);

// Order Model
const OrderSchema = new mongoose.Schema({
    customerId: { type: String, required: true },
    serviceId: { type: String, required: true },
    serviceName: String,
    deviceType: String,
    deviceBrand: String,
    deviceModel: String,
    issueType: String,
    description: String,
    address: { type: String, required: true },
    preferredTime: Date,
    amount: { type: Number, required: true },
    status: { 
        type: String, 
        enum: ['pending', 'confirmed', 'in-progress', 'completed', 'cancelled'],
        default: 'pending'
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'paid', 'refunded'],
        default: 'pending'
    },
    deliveryPartnerId: String,
    shopId: String,
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const Order = mongoose.model('Order', OrderSchema);

// Payment Model
const PaymentSchema = new mongoose.Schema({
    orderId: { type: String, required: true },
    customerId: { type: String, required: true },
    amount: { type: Number, required: true },
    method: { type: String, required: true },
    status: { type: String, default: 'completed' },
    transactionId: String,
    createdAt: { type: Date, default: Date.now }
});

const Payment = mongoose.model('Payment', PaymentSchema);

// Review Model
const ReviewSchema = new mongoose.Schema({
    orderId: { type: String, required: true },
    serviceId: { type: String, required: true },
    customerId: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: String,
    createdAt: { type: Date, default: Date.now }
});

const Review = mongoose.model('Review', ReviewSchema);

// Subscription Model
const SubscriptionSchema = new mongoose.Schema({
    userId: { type: String, required: true },
    plan: { type: String, required: true },
    price: { type: Number, required: true },
    features: [String],
    status: { type: String, default: 'active' },
    startDate: { type: Date, default: Date.now },
    endDate: Date,
    createdAt: { type: Date, default: Date.now }
});

const Subscription = mongoose.model('Subscription', SubscriptionSchema);

// ==================== HELPER FUNCTIONS ====================

// Initialize demo data (only in development)
async function initializeData() {
    if (process.env.NODE_ENV === 'production') {
        return;
    }

    try {
        const serviceCount = await Service.countDocuments();
        if (serviceCount > 0) {
            return;
        }

        const demoServices = [
            {
                name: 'Screen Replacement',
                device: 'iPhone / Samsung / All Smartphones',
                price: 4999,
                duration: 45,
                description: 'Original quality OLED/LCD display replacement',
                rating: 4.8,
                reviewCount: 234,
                category: 'screen'
            },
            {
                name: 'Battery Replacement',
                device: 'All Devices',
                price: 2499,
                duration: 30,
                description: 'High capacity genuine battery for phones & laptops',
                rating: 4.9,
                reviewCount: 189,
                category: 'battery'
            },
            {
                name: 'Laptop Repair',
                device: 'All Laptop Brands',
                price: 3499,
                duration: 60,
                description: 'Hardware & software issues, upgrades, cleaning',
                rating: 4.7,
                reviewCount: 156,
                category: 'laptop'
            }
        ];

        await Service.insertMany(demoServices);
        console.log('✅ Demo services initialized');
    } catch (error) {
        console.error('Error initializing data:', error);
    }
}

// ==================== AUTHENTICATION MIDDLEWARE ====================

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid or expired token' });
        }
        req.user = user;
        next();
    });
};

const authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        next();
    };
};

// ==================== AUTH ENDPOINTS ====================

app.post('/api/auth/register', authLimiter, async (req, res) => {
    try {
        const { email, password, name, role, phone, address } = req.body;

        if (!email || !password || !name || !role) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ error: 'User already exists' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = new User({
            email,
            password: hashedPassword,
            name,
            role,
            phone: phone || '',
            address: address || ''
        });

        await user.save();

        const token = jwt.sign(
            { id: user._id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        const userResponse = user.toObject();
        delete userResponse.password;

        res.status(201).json({
            message: 'User registered successfully',
            user: userResponse,
            token
        });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Registration failed' });
    }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const token = jwt.sign(
            { id: user._id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        const userResponse = user.toObject();
        delete userResponse.password;

        res.json({
            message: 'Login successful',
            user: userResponse,
            token
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json(user);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== SERVICES ENDPOINTS ====================

app.get('/api/services', async (req, res) => {
    try {
        const { category, search, minPrice, maxPrice } = req.query;
        let query = { active: true };

        if (category) query.category = category;
        if (minPrice) query.price = { $gte: parseInt(minPrice) };
        if (maxPrice) query.price = { ...query.price, $lte: parseInt(maxPrice) };
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { description: { $regex: search, $options: 'i' } }
            ];
        }

        const services = await Service.find(query);
        res.json(services);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/services/:id', async (req, res) => {
    try {
        const service = await Service.findById(req.params.id);
        if (!service) {
            return res.status(404).json({ error: 'Service not found' });
        }
        res.json(service);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/services', authenticateToken, authorize('shop', 'admin'), async (req, res) => {
    try {
        const service = new Service({
            ...req.body,
            shopId: req.user.id
        });
        await service.save();
        res.status(201).json(service);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== ORDERS ENDPOINTS ====================

app.post('/api/orders', authenticateToken, authorize('customer'), async (req, res) => {
    try {
        const service = await Service.findById(req.body.serviceId);
        if (!service) {
            return res.status(404).json({ error: 'Service not found' });
        }

        const order = new Order({
            ...req.body,
            customerId: req.user.id,
            serviceName: service.name,
            amount: service.price,
            shopId: service.shopId
        });

        await order.save();
        res.status(201).json(order);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/orders', authenticateToken, async (req, res) => {
    try {
        let query = {};

        if (req.user.role === 'customer') {
            query.customerId = req.user.id;
        } else if (req.user.role === 'shop') {
            query.shopId = req.user.id;
        } else if (req.user.role === 'delivery') {
            query.deliveryPartnerId = req.user.id;
        }

        if (req.query.status) query.status = req.query.status;
        if (req.query.paymentStatus) query.paymentStatus = req.query.paymentStatus;

        const orders = await Order.find(query).sort({ createdAt: -1 });
        res.json(orders);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.patch('/api/orders/:id/status', authenticateToken, async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }

        order.status = req.body.status;
        order.updatedAt = new Date();
        await order.save();

        res.json(order);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== PAYMENTS ENDPOINTS ====================

app.post('/api/payments', authenticateToken, authorize('customer'), async (req, res) => {
    try {
        const order = await Order.findById(req.body.orderId);
        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }

        const payment = new Payment({
            orderId: req.body.orderId,
            customerId: req.user.id,
            amount: req.body.amount,
            method: req.body.method,
            transactionId: `TXN${Date.now()}`,
            status: 'completed'
        });

        await payment.save();

        order.paymentStatus = 'paid';
        order.status = 'confirmed';
        order.updatedAt = new Date();
        await order.save();

        res.status(201).json({ message: 'Payment processed successfully', payment, order });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== REVIEWS ENDPOINTS ====================

app.post('/api/reviews', authenticateToken, authorize('customer'), async (req, res) => {
    try {
        const review = new Review({
            ...req.body,
            customerId: req.user.id
        });

        await review.save();

        // Update service rating
        const reviews = await Review.find({ serviceId: req.body.serviceId });
        const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
        
        await Service.findByIdAndUpdate(req.body.serviceId, {
            rating: Math.round(avgRating * 10) / 10,
            reviewCount: reviews.length
        });

        res.status(201).json(review);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== HEALTH & MONITORING ====================

app.get('/health', (req, res) => {
    res.json({ 
        status: 'OK', 
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'development',
        database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
    });
});

// ==================== ERROR HANDLING ====================

app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ 
        error: process.env.NODE_ENV === 'production' ? 'Something went wrong!' : err.message 
    });
});

// ==================== START SERVER ====================

const server = app.listen(PORT, () => {
    console.log(`🚀 QuickFix & Go API running on port ${PORT}`);
    console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`🔒 CORS enabled for: ${allowedOrigins.join(', ')}`);
    
    if (process.env.NODE_ENV !== 'production') {
        initializeData();
    }
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received. Closing server gracefully...');
    server.close(() => {
        mongoose.connection.close(false, () => {
            console.log('Server closed');
            process.exit(0);
        });
    });
});

module.exports = app;
