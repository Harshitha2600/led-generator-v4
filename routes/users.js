const express = require('express');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');

const router = express.Router();

router.get('/', protect, adminOnly, async (req, res) => {
  try {
    const users = await User.find({}).select('-password -resetToken -resetTokenExpiry').sort({ createdAt: -1 });
    res.json({ success: true, users });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/', protect, adminOnly, async (req, res) => {
  try {
    const { username, email, password, role, isActive } = req.body || {};
    if (!username || !email || !password) {
      return res.status(400).json({ success: false, error: 'Username, email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) {
      return res.status(400).json({ success: false, error: 'Email is already registered.' });
    }

    const user = new User({
      username: String(username).trim(),
      email: normalizedEmail,
      password,
      role: 'subadmin',
      isActive: typeof isActive === 'boolean' ? isActive : true,
    });

    await user.save();
    return res.json({ success: true, user: { id: user._id, username: user.username, email: user.email, role: user.role, isActive: user.isActive } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const { username, email, role, isActive, password } = req.body || {};
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found.' });

    if (username) user.username = String(username).trim();
    if (email) user.email = String(email).trim().toLowerCase();
    if (role) user.role = role === 'subadmin' ? 'subadmin' : user.role;
    if (typeof isActive === 'boolean') user.isActive = isActive;
    if (password) user.password = password;

    await user.save();
    res.json({ success: true, user: { id: user._id, username: user.username, email: user.email, role: user.role, isActive: user.isActive } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    if (req.params.id === req.user.id.toString()) {
      return res.status(400).json({ success: false, error: 'Cannot delete yourself.' });
    }

    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found.' });
    res.json({ success: true, message: 'User deleted.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
