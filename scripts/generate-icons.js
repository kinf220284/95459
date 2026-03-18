/**
 * Generate placeholder icons for 95459 extension
 * Run with: node scripts/generate-icons.js
 *
 * Requires: npm install canvas
 */

const { createCanvas } = require('canvas');
const fs = require('fs');
const path = require('path');

const sizes = [16, 32, 48, 128];
const outputDir = path.join(__dirname, '..', 'assets', 'icons');

// Ensure output directory exists
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

sizes.forEach(size => {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Background - dark blue
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, size, size);

  // Moon crescent - golden
  ctx.fillStyle = '#c9a87c';
  ctx.beginPath();
  const centerX = size / 2;
  const centerY = size / 2;
  const radius = size * 0.35;

  // Draw full circle
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.fill();

  // Cut out crescent
  ctx.fillStyle = '#1a1a2e';
  ctx.beginPath();
  ctx.arc(centerX + radius * 0.4, centerY - radius * 0.2, radius * 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Save file
  const buffer = canvas.toBuffer('image/png');
  const filename = path.join(outputDir, `icon${size}.png`);
  fs.writeFileSync(filename, buffer);
  console.log(`Created ${filename}`);
});

console.log('Done! Icons generated in assets/icons/');
