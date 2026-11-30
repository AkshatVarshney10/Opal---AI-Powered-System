const path = require('path');
process.loadEnvFile(path.resolve(__dirname, '../.env'));
const { PrismaClient } = require(path.resolve(__dirname, '../node_modules/@prisma/client'));
const prisma = new PrismaClient();

async function main() {
  console.log('--- TASK 6 VERIFICATION SUITE ---');

  // Find a test workspace
  const workspace = await prisma.workSpace.findFirst({
    include: { User: true, members: true }
  });

  if (!workspace) throw new Error('No workspace found');
  console.log(`Using test workspace: "${workspace.name}" (ID: ${workspace.id})`);
  console.log(`Workspace Owner: ${workspace.User?.firstname} ${workspace.User?.lastname} (ID: ${workspace.userId})`);

  // Find a second user to act as member
  let memberUser = await prisma.user.findFirst({
    where: { id: { not: workspace.userId } }
  });

  if (!memberUser) {
    console.log('Creating a test user for membership testing...');
    memberUser = await prisma.user.create({
      data: {
        clerkid: 'test_member_' + Date.now(),
        email: `test_member_${Date.now()}@example.com`,
        firstname: 'Test',
        lastname: 'Member',
      }
    });
  }
  console.log(`Using test member: ${memberUser.firstname} ${memberUser.lastname} (${memberUser.email})`);

  // 1. Create a member record with default role MEMBER
  const memberRecord = await prisma.member.create({
    data: {
      userId: memberUser.id,
      workSpaceId: workspace.id,
      role: 'MEMBER',
    }
  });
  console.log(`1. Created member record: ${memberRecord.id} with role: ${memberRecord.role}`);

  // 2. Test updating member role to ADMIN and VIEWER
  const updatedToAdmin = await prisma.member.update({
    where: { id: memberRecord.id },
    data: { role: 'ADMIN' }
  });
  console.log(`2. Updated member role to: ${updatedToAdmin.role}`);
  if (updatedToAdmin.role !== 'ADMIN') throw new Error('Failed to update role to ADMIN');

  const updatedToViewer = await prisma.member.update({
    where: { id: memberRecord.id },
    data: { role: 'VIEWER' }
  });
  console.log(`   Updated member role to: ${updatedToViewer.role}`);
  if (updatedToViewer.role !== 'VIEWER') throw new Error('Failed to update role to VIEWER');

  // 3. Test creating a pending invitation
  const inviteRecord = await prisma.invite.create({
    data: {
      senderId: workspace.userId,
      recieverId: memberUser.id,
      workSpaceId: workspace.id,
      role: 'ADMIN',
      content: 'Invitation to test workspace',
    }
  });
  console.log(`3. Created pending invitation: ${inviteRecord.id} with role: ${inviteRecord.role}`);

  // 4. Test querying workspace members and invites
  const queried = await prisma.workSpace.findUnique({
    where: { id: workspace.id },
    include: {
      User: true,
      members: {
        include: { User: true }
      },
      invite: {
        where: { accepted: false }
      }
    }
  });

  console.log(`4. Queried workspace data:`);
  console.log(`   - Members count: ${queried.members.length}`);
  console.log(`   - Pending invites count: ${queried.invite.length}`);
  const hasMember = queried.members.some(m => m.id === memberRecord.id);
  const hasInvite = queried.invite.some(i => i.id === inviteRecord.id);
  if (!hasMember) throw new Error('Member not found in workspace query');
  if (!hasInvite) throw new Error('Invite not found in workspace query');

  // 5. Test cancelling the invite
  await prisma.invite.delete({
    where: { id: inviteRecord.id }
  });
  console.log('5. Cancelled pending invitation successfully');

  // 6. Test removing the member
  await prisma.member.delete({
    where: { id: memberRecord.id }
  });
  console.log('6. Removed member record successfully');

  console.log('\n[PASS] All Task 6 Member & Workspace Permission database operations verified successfully!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
