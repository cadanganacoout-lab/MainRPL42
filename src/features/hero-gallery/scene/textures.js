import * as THREE from "three";

let glowTexture;
let poolTexture;

function canvasTexture(draw, width = 256, height = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function getGlowTexture() {
  if (!glowTexture) {
    glowTexture = canvasTexture(context => {
      const gradient = context.createRadialGradient(128, 132, 20, 128, 132, 124);
      gradient.addColorStop(0, "rgba(255, 246, 224, .78)");
      gradient.addColorStop(0.55, "rgba(255, 246, 224, .24)");
      gradient.addColorStop(1, "rgba(255, 246, 224, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 256, 256);
      context.save();
      context.globalCompositeOperation = "destination-in";
      context.beginPath();
      context.moveTo(20, 245);
      context.lineTo(20, 112);
      context.arcTo(20, 20, 128, 20, 108);
      context.arcTo(236, 20, 236, 112, 108);
      context.lineTo(236, 245);
      context.closePath();
      context.fill();
      context.restore();
    });
  }
  return glowTexture;
}

export function getPoolTexture() {
  if (!poolTexture) {
    poolTexture = canvasTexture(context => {
      const gradient = context.createRadialGradient(128, 128, 12, 128, 128, 126);
      gradient.addColorStop(0, "rgba(255, 246, 224, .5)");
      gradient.addColorStop(0.55, "rgba(255, 246, 224, .18)");
      gradient.addColorStop(1, "rgba(255, 246, 224, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 256, 256);
    });
  }
  return poolTexture;
}

export function makeLabelTexture(artist, title) {
  const texture = canvasTexture(context => {
    context.fillStyle = "#f6f5f1";
    context.fillRect(0, 0, 512, 168);
    context.fillStyle = "#26262b";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "600 38px Georgia, serif";
    context.fillText(artist.slice(0, 28), 256, 58, 480);
    context.font = "italic 34px Georgia, serif";
    context.fillText(title.slice(0, 30), 256, 116, 480);
  }, 512, 512);
  texture.anisotropy = 4;
  return texture;
}
