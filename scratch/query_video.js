const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', 'opal-webprodigies', '.env');
const env = fs.readFileSync(envPath, 'utf8');
env.split('\n').forEach(l => {
  const parts = l.trim().split('=');
  if (parts[0] && !parts[0].startsWith('#') && parts.length > 1) {
    process.env[parts[0].trim()] = parts.slice(1).join('=').trim();
  }
});

const { PrismaClient } = require('../opal-webprodigies/node_modules/@prisma/client');
const prisma = new PrismaClient();

async function main() {
  try {
    const v = await prisma.video.findUnique({
      where: { id: '47ab116f-2624-4deb-ae92-f73a102484f4' }
    });
    console.log('VIDEO RECORD IN DB:');
    console.log(JSON.stringify(v, null, 2));

    const latestVideos = await prisma.video.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' }
    });
    console.log('\nLATEST 5 VIDEOS IN DB:');
    latestVideos.forEach(lv => {
      console.log(`- ID: ${lv.id}, Title: ${lv.title}, Source: ${lv.source}, Thumbnail: ${lv.thumbnail}, CloudFront: ${lv.cloudFrontUrl}, Processing: ${lv.processing}`);
    });
  } catch (err) {
    console.error('Error querying DB:', err.message);
  } finally {
    await prisma.$disconnect();
  }
}

main();
