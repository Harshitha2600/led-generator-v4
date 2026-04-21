const mongoose = require('mongoose');

const lineSchema = new mongoose.Schema({
  text: { type: String, required: true },
  color: { type: String, default: '#ffffff' },
});

const boardSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  subadminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  type: { type: String, enum: ['text', 'image', 'video', 'led-art'], default: 'text' },
  textLines: { type: [lineSchema], default: [] },
  displayMode: { type: String, enum: ['led', 'plain', 'scroll-left', 'scroll-right', 'static'], default: 'led' },
  width: { type: Number, required: true, default: 8 },
  height: { type: Number, required: true, default: 4 },
  widthFt: { type: Number, required: true, default: 8 },
  heightFt: { type: Number, required: true, default: 4 },
  pixelPitch: { type: Number, required: true, default: 10 },
  pitchCode: { type: String, required: true, default: 'P10' },
  ledOn: { type: String, default: '#ff3b3b' },
  ledOff: { type: String, default: '#0f0f0f' },
  animation: { type: String, enum: ['static', 'scroll', 'blink', 'fade'], default: 'static' },
  animationSpeed: { type: Number, default: 4 },
  lines: { type: [lineSchema], default: [] },
  imageData: { type: String, default: '' },
  videoData: { type: String, default: '' },
  scrollDirection: { type: String, enum: ['left', 'right', 'static'], default: 'left' },
  scrollSpeed: { type: Number, default: 5 },
  scrollLoop: { type: Boolean, default: true },
  fontColor: { type: String, default: '#ffffff' },
  ledArt: {
    pattern: { type: String, enum: ['rainbow', 'wave', 'pulse', 'solid', 'custom'], default: 'rainbow' },
    primaryColor: { type: String, default: '#0078ff' },
    secondaryColor: { type: String, default: '#00c48c' },
    speed: { type: Number, default: 5 },
    imageData: { type: String, default: '' },
  },
  views: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

boardSchema.pre('save', function(next) {
  this.widthFt = this.width || this.widthFt;
  this.heightFt = this.height || this.heightFt;
  this.width = this.widthFt;
  this.height = this.heightFt;
  if (this.assignedTo && !this.subadminId) this.subadminId = this.assignedTo;
  if (this.subadminId && !this.assignedTo) this.assignedTo = this.subadminId;
  if (this.textLines && this.textLines.length) this.lines = this.textLines;
  if (!this.textLines?.length && this.lines?.length) this.textLines = this.lines;
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Board', boardSchema);
