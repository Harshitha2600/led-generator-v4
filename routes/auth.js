const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'change-me';
const JWT_EXPIRES = '7d';

function signToken(user) {
  return jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: JWT_EXPIRES });
}

router.post('/signup', async (req, res) => {
  try {
    const { username, email, password, role } = req.body || {};
    if (!email || !password || !username) {
      return res.status(400).json({ message: 'Username, email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(400).json({ message: 'User already exists' });
    }

    const resolvedRole = String(role || 'subadmin').toLowerCase() === 'admin' ? 'admin' : 'subadmin';
    const user = new User({
      username: String(username).trim(),
      email: normalizedEmail,
      password,
      role: resolvedRole,
      isActive: true,
    });
    await user.save();
    return res.json({
      message: 'Account created successfully',
      user: {
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    return res.status(500).json({ message: 'Server error' });
  }
});

router.post('/signin', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!user) return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    if (!user.isActive) return res.status(403).json({ success: false, error: 'Account is inactive.' });

    const isValid = await user.comparePassword(password);
    if (!isValid) return res.status(401).json({ success: false, error: 'Invalid credentials.' });

    const token = signToken(user);
    res.cookie('access_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.json({
      token,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.password = String(password);
    await user.save();

    return res.json({ message: 'Password updated successfully' });
  } catch (err) {
    return res.status(500).json({ message: 'Server error' });
  }
});

const { protect } = require('../middleware/auth');
router.get('/me', protect, async (req, res) => {
  if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required.' });
  return res.json({ success: true, user: req.user });
});

module.exports = router;
