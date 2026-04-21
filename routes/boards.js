const express = require('express');
const Board = require('../models/Board');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');

const router = express.Router();

function slugify(value) {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `board-${Math.random().toString(36).slice(2, 8)}`;
}

async function ensureUniqueSlug(base, ignoreId = null) {
  let candidate = slugify(base);
  let counter = 0;
  while (await Board.exists(ignoreId ? { slug: candidate, _id: { $ne: ignoreId } } : { slug: candidate })) {
    counter += 1;
    candidate = `${slugify(base)}-${counter}`;
  }
  return candidate;
}

function canAccessBoard(user, board) {
  if (user.role === 'admin') return true;
  const userId = String(user._id);
  return (board.subadminId && String(board.subadminId) === userId) || (board.assignedTo && String(board.assignedTo) === userId);
}

function buildBoardScopeQuery(user) {
  if (user.role === 'admin') return {};
  return { $or: [{ subadminId: user._id }, { assignedTo: user._id }] };
}

function normalizeLines(payload) {
  const src = Array.isArray(payload.textLines) ? payload.textLines : payload.lines;
  return Array.isArray(src)
    ? src.map((line) => ({ text: String(line.text || ''), color: String(line.color || '#ffffff') }))
    : [];
}

function toBoardResponse(board) {
  const lines = board.textLines?.length ? board.textLines : board.lines || [];
  return {
    ...board,
    textLines: lines,
    lines,
    width: board.width || board.widthFt,
    height: board.height || board.heightFt,
  };
}

function normalizeType(type) {
  return ['text', 'image', 'video', 'led-art'].includes(String(type)) ? String(type) : 'text';
}

function normalizeDisplayMode(displayMode) {
  return ['led', 'plain', 'scroll-left', 'scroll-right', 'static'].includes(String(displayMode)) ? String(displayMode) : 'led';
}

function normalizeLedArt(payload = {}) {
  return {
    pattern: ['rainbow', 'wave', 'pulse', 'solid', 'custom'].includes(String(payload.pattern)) ? String(payload.pattern) : 'rainbow',
    primaryColor: String(payload.primaryColor || '#0078ff'),
    secondaryColor: String(payload.secondaryColor || '#00c48c'),
    speed: Math.max(1, Math.min(10, Number(payload.speed) || 5)),
    imageData: String(payload.imageData || ''),
  };
}

router.get('/', protect, async (req, res) => {
  try {
    const query = buildBoardScopeQuery(req.user);
    const boardsRaw = await Board.find(query)
      .populate('createdBy', 'username email role')
      .populate('subadminId', 'username email role')
      .populate('assignedTo', 'username email role')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    const boards = boardsRaw.map((board) => toBoardResponse(board));
    res.json({ success: true, boards });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/', protect, async (req, res) => {
  try {
    const { name, slug, assignedTo, imageData, videoData, type, displayMode, width, height, widthFt, heightFt, pixelPitch, pitchCode, ledOn, ledOff, animation, animationSpeed, scrollDirection, scrollSpeed, scrollLoop, fontColor, ledArt } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Board name is required.' });
    }
    const mappedLines = normalizeLines(req.body || {});
    const newSlug = slug ? await ensureUniqueSlug(slug) : await ensureUniqueSlug(name);

    let assignedToId = null;
    if (assignedTo) {
      const assignee = await User.findOne({ _id: assignedTo, role: 'subadmin', isActive: true });
      if (!assignee) return res.status(400).json({ success: false, error: 'Assigned user must be an active subadmin.' });
      assignedToId = assignee._id;
    }

    const board = await Board.create({
      name: String(name).trim(),
      slug: newSlug,
      createdBy: req.user._id,
      assignedTo: assignedToId,
      subadminId: assignedToId,
      type: normalizeType(type),
      displayMode: normalizeDisplayMode(displayMode),
      textLines: mappedLines,
      lines: mappedLines,
      imageData: String(imageData || ''),
      videoData: String(videoData || ''),
      width: Number(width ?? widthFt) || 8,
      height: Number(height ?? heightFt) || 4,
      widthFt: Number(widthFt) || 8,
      heightFt: Number(heightFt) || 4,
      pixelPitch: Number(pixelPitch) || 10,
      pitchCode: String(pitchCode || `P${Number(pixelPitch) || 10}`),
      ledOn: String(ledOn || '#ff3b3b'),
      ledOff: String(ledOff || '#0f0f0f'),
      animation: ['static', 'scroll', 'blink', 'fade'].includes(String(animation || '').toLowerCase()) ? String(animation).toLowerCase() : 'static',
      animationSpeed: Math.max(1, Math.min(8, Number(animationSpeed) || 4)),
      scrollDirection: ['left', 'right', 'static'].includes(String(scrollDirection)) ? String(scrollDirection) : 'left',
      scrollSpeed: Math.max(1, Math.min(10, Number(scrollSpeed) || 5)),
      scrollLoop: scrollLoop !== false,
      fontColor: String(fontColor || '#ffffff'),
      ledArt: normalizeLedArt(ledArt),
    });
    const populated = await Board.findById(board._id).populate('createdBy', 'username email role').populate('assignedTo', 'username email role').lean();
    res.status(201).json({ success: true, board: toBoardResponse(populated), slug: board.slug, url: `/board/${board.slug}` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/:slug', protect, async (req, res) => {
  try {
    const slug = String(req.params.slug).trim();
    const board = await Board.findOne({ slug });
    if (!board) return res.status(404).json({ success: false, error: 'Board not found.' });
    if (!canAccessBoard(req.user, board)) {
      return res.status(403).json({
        success: false,
        error: 'Not allowed to update this board.',
        debug: {
          currentUserId: String(req.user._id),
          currentUserRole: String(req.user.role || ''),
          boardSlug: String(board.slug || ''),
          boardCreatedBy: String(board.createdBy || ''),
          boardAssignedTo: String(board.assignedTo || ''),
          boardSubadminId: String(board.subadminId || ''),
        },
      });
    }

    const { name, assignedTo, imageData, videoData, type, displayMode, width, height, widthFt, heightFt, pixelPitch, pitchCode, ledOn, ledOff, animation, animationSpeed, scrollDirection, scrollSpeed, scrollLoop, fontColor, ledArt } = req.body || {};
    const updateData = {};

    if (name !== undefined) updateData.name = String(name).trim() || board.name;
    const mappedLines = normalizeLines(req.body || {});
    if (mappedLines.length || Array.isArray(req.body?.lines) || Array.isArray(req.body?.textLines)) {
      updateData.lines = mappedLines;
      updateData.textLines = mappedLines;
    }
    if (imageData !== undefined) updateData.imageData = String(imageData || '');
    if (videoData !== undefined) updateData.videoData = String(videoData || '');
    if (type !== undefined) updateData.type = normalizeType(type);
    if (displayMode !== undefined) updateData.displayMode = normalizeDisplayMode(displayMode);
    if (width !== undefined) updateData.width = Number(width) || board.width;
    if (height !== undefined) updateData.height = Number(height) || board.height;
    if (widthFt !== undefined) updateData.widthFt = Number(widthFt) || board.widthFt;
    if (heightFt !== undefined) updateData.heightFt = Number(heightFt) || board.heightFt;
    if (pixelPitch !== undefined) updateData.pixelPitch = Number(pixelPitch) || board.pixelPitch;
    if (pitchCode !== undefined) updateData.pitchCode = String(pitchCode) || board.pitchCode;
    if (ledOn !== undefined) updateData.ledOn = String(ledOn || board.ledOn);
    if (ledOff !== undefined) updateData.ledOff = String(ledOff || board.ledOff);
    if (animation !== undefined && ['static', 'scroll', 'blink', 'fade'].includes(String(animation).toLowerCase())) {
      updateData.animation = String(animation).toLowerCase();
    }
    if (animationSpeed !== undefined) updateData.animationSpeed = Math.max(1, Math.min(8, Number(animationSpeed) || board.animationSpeed));
    if (scrollDirection !== undefined && ['left', 'right', 'static'].includes(String(scrollDirection))) updateData.scrollDirection = String(scrollDirection);
    if (scrollSpeed !== undefined) updateData.scrollSpeed = Math.max(1, Math.min(10, Number(scrollSpeed) || board.scrollSpeed));
    if (scrollLoop !== undefined) updateData.scrollLoop = scrollLoop !== false;
    if (fontColor !== undefined) updateData.fontColor = String(fontColor || '#ffffff');
    if (ledArt !== undefined) updateData.ledArt = normalizeLedArt(ledArt);

    if (assignedTo !== undefined) {
      if (!assignedTo) {
        updateData.assignedTo = null;
        updateData.subadminId = null;
      } else {
        if (req.user.role !== 'admin') return res.status(403).json({ success: false, error: 'Only admin can assign boards.' });
        const assignee = await User.findOne({ _id: assignedTo, role: 'subadmin', isActive: true });
        if (!assignee) return res.status(400).json({ success: false, error: 'Assigned user must be an active subadmin.' });
        updateData.assignedTo = assignee._id;
        updateData.subadminId = assignee._id;
      }
    }

    updateData.updatedAt = Date.now();
    if (updateData.width !== undefined && updateData.widthFt === undefined) updateData.widthFt = updateData.width;
    if (updateData.height !== undefined && updateData.heightFt === undefined) updateData.heightFt = updateData.height;
    if (updateData.widthFt !== undefined && updateData.width === undefined) updateData.width = updateData.widthFt;
    if (updateData.heightFt !== undefined && updateData.height === undefined) updateData.height = updateData.heightFt;

    await Board.updateOne({ slug }, { $set: updateData });
    const populated = await Board.findOne({ slug })
      .populate('createdBy', 'username email role')
      .populate('subadminId', 'username email role')
      .populate('assignedTo', 'username email role')
      .lean();
    res.json({ success: true, board: toBoardResponse(populated), slug: populated.slug, url: `/board/${populated.slug}` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/:slug', protect, adminOnly, async (req, res) => {
  try {
    const board = await Board.findOneAndDelete({ slug: req.params.slug });
    if (!board) return res.status(404).json({ success: false, error: 'Board not found.' });
    res.json({ success: true, message: 'Board deleted.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/by-slug/:slug', async (req, res) => {
  try {
    const board = await Board.findOne({ slug: req.params.slug })
      .populate('createdBy', 'username email role')
      .populate('subadminId', 'username email role')
      .populate('assignedTo', 'username email role')
      .lean();
    if (!board) return res.status(404).json({ success: false, error: 'Board not found.' });
    res.json({ success: true, board: toBoardResponse(board) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/stats/dashboard/summary', protect, async (req, res) => {
  try {
    const query = buildBoardScopeQuery(req.user);
    const boards = await Board.find(query).sort({ createdAt: -1 }).limit(5).lean();
    const totalBoards = await Board.countDocuments(query);
    const viewAgg = await Board.aggregate([
      { $match: query },
      { $group: { _id: null, totalViews: { $sum: '$views' } } },
    ]);
    const totalViews = viewAgg[0]?.totalViews || 0;
    const stats = { totalBoards, totalViews, totalUsers: 0, recentBoards: boards };
    if (req.user.role === 'admin') stats.totalUsers = await User.countDocuments({});
    res.json({ success: true, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
