const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  const videos = await prisma.video.findMany({
    select: { id: true, title: true, processing: true, cloudFrontUrl: true, source: true, createdAt: true }
  });
  console.log(`Total videos found: ${videos.length}`);
  for (const v of videos) {
    console.log(`Video [${v.id}]: processing=${v.processing}, cloudFrontUrl=${v.cloudFrontUrl || 'null'}, source=${v.source}`);
    if (v.processing) {
      await prisma.video.update({
        where: { id: v.id },
        data: {
          processing: false,
          cloudFrontUrl: v.cloudFrontUrl || `http://localhost:5000/temp/${v.source}`
        }
      });
      console.log(`✅ Recovered stuck processing for video: ${v.id}`);
    }
  }
}

run()
  .catch((err) => console.error("Error recovering videos:", err))
  .finally(() => prisma.$disconnect());
