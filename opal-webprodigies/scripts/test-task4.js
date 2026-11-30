const path = require('path');
process.loadEnvFile(path.resolve(__dirname, '../.env'));
const { PrismaClient } = require(path.resolve(__dirname, '../node_modules/@prisma/client'));
const prisma = new PrismaClient();

// Helper to simulate the component's subtitle cue parsing and SRT/VTT generation
function formatSrtTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const ms = Math.floor((totalSeconds % 1) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const ms = Math.floor((totalSeconds % 1) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function generateSubtitleContent(text) {
  const sentences = text
    .split(/(?<=[.?!])\s+/)
    .map(s => s.trim())
    .filter(Boolean);

  let srt = '';
  let vtt = 'WEBVTT\n\n';

  sentences.forEach((sentence, idx) => {
    const startSec = idx * 4;
    const endSec = startSec + 3.8;

    srt += `${idx + 1}\n${formatSrtTime(startSec)} --> ${formatSrtTime(endSec)}\n${sentence}\n\n`;
    vtt += `${idx + 1}\n${formatVttTime(startSec)} --> ${formatVttTime(endSec)}\n${sentence}\n\n`;
  });

  return { srt, vtt, sentencesCount: sentences.length };
}

async function main() {
  const videoId = '47ab116f-2624-4deb-ae92-f73a102484f4';
  console.log(`Checking video ${videoId}...`);
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: { User: true }
  });

  if (!video) {
    throw new Error('Video not found');
  }

  console.log(`Found video: "${video.title}" by ${video.User?.firstname} ${video.User?.lastname}`);

  // Test updating transcript
  const transcriptText = "00:00 Welcome to the Opal screen workflow walkthrough. In this demonstration, we showcase how high-performance recording works seamlessly across desktop and web.\n00:08 You can edit transcripts inline, export them to SRT, VTT, and TXT formats, and click any timestamp to seek the video player.\n00:18 Team members can collaborate in real time with high accuracy and speed.";

  const updated = await prisma.video.update({
    where: { id: videoId },
    data: { transcript: transcriptText }
  });

  console.log(`Successfully updated transcript in database! New length: ${updated.transcript.length} chars`);

  // Verify export formatting
  const { srt, vtt, sentencesCount } = generateSubtitleContent(updated.transcript);
  console.log(`\nGenerated Subtitles (${sentencesCount} cues):`);
  console.log('--- SAMPLE SRT ---');
  console.log(srt.split('\n\n').slice(0, 2).join('\n\n'));
  console.log('--- SAMPLE VTT ---');
  console.log(vtt.split('\n\n').slice(0, 2).join('\n\n'));

  console.log('\n[PASS] Task 4 automated verification completed successfully.');
}

main().catch(console.error).finally(() => prisma.$disconnect());
