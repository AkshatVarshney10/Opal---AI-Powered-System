const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const video = await prisma.video.findUnique({
    where: { id: '47ab116f-2624-4deh-ae92-f73a102484f4' }
  });
  console.log('Video in DB:');
  console.log(JSON.stringify(video, null, 2));

  const allVideos = await prisma.video.findMany({
    orderBy: { createdAt: 'desc' },
    take: 5
  });
  console.log('\nLatest 5 videos:');
  console.log(allVideos.map(v => ({ id: v.id, title: v.title, source: v.source, processing: v.processing, createdAt: v.createdAt })));
}

main().catch(console.error).finally(() => prisma.$disconnect());
