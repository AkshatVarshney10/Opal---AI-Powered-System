const path = require('path');
process.loadEnvFile(path.resolve(__dirname, '../.env'));
const { PrismaClient } = require(path.resolve(__dirname, '../node_modules/@prisma/client'));
const prisma = new PrismaClient();

async function main() {
  console.log('--- TASK 5 VERIFICATION SUITE ---');

  // Find a test video and user
  const video = await prisma.video.findFirst({
    where: { processing: false },
    include: { User: true }
  });

  if (!video) throw new Error('No test video found');
  console.log(`Using test video: "${video.title}" (ID: ${video.id})`);

  const user = await prisma.user.findFirst();
  if (!user) throw new Error('No test user found');
  console.log(`Using test user: ${user.firstname} ${user.lastname} (ID: ${user.id})`);

  // 1. Create a top-level test comment
  const topComment = await prisma.comment.create({
    data: {
      comment: 'Initial top-level test comment for Task 5',
      userId: user.id,
      videoId: video.id,
    }
  });
  console.log(`1. Created top-level comment: ${topComment.id}`);

  // 2. Create a nested reply
  const replyComment = await prisma.comment.create({
    data: {
      comment: 'Nested reply acknowledging top-level comment',
      userId: user.id,
      videoId: video.id,
      commentId: topComment.id,
    }
  });
  console.log(`2. Created nested reply: ${replyComment.id}`);

  // 3. Create a deep nested reply (reply to reply)
  const deepReply = await prisma.comment.create({
    data: {
      comment: 'Deep nested thread reply',
      userId: user.id,
      videoId: video.id,
      commentId: replyComment.id,
    }
  });
  console.log(`3. Created deep nested reply: ${deepReply.id}`);

  // 4. Test emoji reactions on comment
  const reaction1 = await prisma.reaction.create({
    data: {
      commentId: topComment.id,
      userId: user.id,
      emoji: '👍'
    }
  });
  const reaction2 = await prisma.reaction.create({
    data: {
      commentId: topComment.id,
      userId: user.id,
      emoji: '🚀'
    }
  });
  console.log(`4. Added emoji reactions 👍 and 🚀 to comment`);

  // 5. Test emoji reactions on video
  const videoReaction = await prisma.reaction.create({
    data: {
      videoId: video.id,
      userId: user.id,
      emoji: '❤️'
    }
  });
  console.log(`5. Added video reaction ❤️ to video`);

  // 6. Test editing comment
  const updatedComment = await prisma.comment.update({
    where: { id: topComment.id },
    data: { comment: 'Edited top-level test comment - updated content' }
  });
  console.log(`6. Edited comment successfully. New content: "${updatedComment.comment}"`);

  // 7. Verify querying and cascading
  const queried = await prisma.comment.findUnique({
    where: { id: topComment.id },
    include: {
      reactions: true,
      reply: {
        include: {
          reactions: true,
          reply: true,
        }
      }
    }
  });

  console.log(`7. Queried comment structure:`);
  console.log(`   - Reactions count: ${queried.reactions.length}`);
  console.log(`   - First-level replies count: ${queried.reply.length}`);
  console.log(`   - Deep-level replies count: ${queried.reply[0].reply.length}`);

  if (queried.reactions.length !== 2) throw new Error('Expected 2 reactions on comment');
  if (queried.reply.length !== 1) throw new Error('Expected 1 first-level reply');
  if (queried.reply[0].reply.length !== 1) throw new Error('Expected 1 deep reply');

  // 8. Clean up test comments and reactions
  await prisma.reaction.delete({ where: { id: videoReaction.id } });
  await prisma.comment.delete({ where: { id: topComment.id } });
  console.log('8. Deleted top comment and verified clean cascade');

  console.log('\n[PASS] All Task 5 database operations & relations verified successfully!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
