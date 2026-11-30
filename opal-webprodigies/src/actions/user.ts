"use server"

import { client } from "@/lib/prisma"
import { currentUser } from "@clerk/nextjs/server"
import nodemailer from "nodemailer"
import Stripe from "stripe"

const stripe = new Stripe(process.env.STRIPE_CLIENT_SECRET as string)

export const sendEmail = async (
    to: string,
    subject: string,
    text: string,
    html?: string
) => {
    try {
        if (!process.env.MAILER_EMAIL || !process.env.MAILER_PASSWORD) {
            return { transporter: null, mailOptions: null }
        }
        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: process.env.MAILER_EMAIL,
                pass: process.env.MAILER_PASSWORD,
            },
        })

        const mailOptions = {
            to,
            subject,
            text,
            html,
        }
        return { transporter, mailOptions }
    } catch {
        return { transporter: null, mailOptions: null }
    }
}

export const onAuthenticateUser = async () => {
    try {
        const user = await currentUser()
        if (!user) {
            return { status: 403, message: "Unauthorized: No user found" }
        }

        const userExist = await client.user.findUnique({
            where: {
                clerkid: user.id,
            },
            include: {
                workspace: {
                    where: {
                        User: {
                            clerkid: user.id
                        },
                    },
                },
                subscription: {
                    select: {
                        plan: true,
                    },
                },
            },
        })
        if (userExist) {
            if (!userExist.workspace || userExist.workspace.length === 0) {
                const newWorkspace = await client.workSpace.create({
                    data: {
                        name: `${userExist.firstname || user.firstName || 'My'}'s Workspace`,
                        type: 'PERSONAL',
                        userId: userExist.id,
                    },
                })
                userExist.workspace = [newWorkspace]
            }
            return {
                status: 200,
                user: userExist
            }
        }
        const newUser = await client.user.create({
            data: {
                clerkid: user.id,
                email: user.emailAddresses[0].emailAddress,
                firstname: user.firstName,
                lastname: user.lastName,
                image: user.imageUrl,
                studio: {
                    create: {},
                },
                subscription: {
                    create: {},
                },
                workspace: {
                    create: {
                        name: `${user.firstName}'s Workspace`,
                        type: "PERSONAL",
                    },
                },
            },
            include: {
                workspace: {
                    where: {
                        User: {
                            clerkid: user.id,
                        },
                    },
                },
                subscription: {
                    select: {
                        plan: true,
                    },
                },
            },
        })
        if (newUser) {
            return {
                status: 201,
                user: newUser
            }
        }
        return {
            status: 400,
            message: "User creation failed",
        }
    } catch (error: any) {
        return {
            status: 500,
            message: "Internal server error",
            error: error?.message || "Internal Server Error",
        }
    }
}

export const getNotifications = async () => {
    try {
        const user = await currentUser();
        if (!user) {
            return {
                status: 403,
                message: "Unauthorized !, User not found",
            }
        }

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true },
        });

        if (!dbUser) {
            return { status: 404, data: { notification: [], _count: { notification: 0 } } };
        }

        const notifications = await client.notification.findMany({
            where: { userId: dbUser.id },
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                userId: true,
                content: true,
                read: true,
                createdAt: true,
            },
        });

        const unreadCount = notifications.filter((n) => !n.read).length;

        return {
            status: 200,
            data: {
                notification: notifications,
                _count: {
                    notification: notifications.length,
                },
                unreadCount,
            },
        };
    } catch (error) {
        return {
            status: 500,
            data: { notification: [], _count: { notification: 0 } },
            error,
        };
    }
};

export const markNotificationAsRead = async (notificationId: string) => {
    try {
        const user = await currentUser();
        if (!user) return { status: 403, message: "Unauthorized" };

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true },
        });
        if (!dbUser) return { status: 404, message: "User not found" };

        const updated = await client.notification.updateMany({
            where: {
                id: notificationId,
                userId: dbUser.id,
            },
            data: {
                read: true,
            },
        });

        return { status: 200, data: updated, message: "Notification marked as read" };
    } catch (error: any) {
        return { status: 500, message: error.message || "Failed to mark as read" };
    }
};

export const markAllNotificationsAsRead = async () => {
    try {
        const user = await currentUser();
        if (!user) return { status: 403, message: "Unauthorized" };

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true },
        });
        if (!dbUser) return { status: 404, message: "User not found" };

        await client.notification.updateMany({
            where: {
                userId: dbUser.id,
                read: false,
            },
            data: {
                read: true,
            },
        });

        return { status: 200, message: "All notifications marked as read" };
    } catch (error: any) {
        return { status: 500, message: error.message || "Failed to mark all as read" };
    }
};

export const dismissNotification = async (notificationId: string) => {
    try {
        const user = await currentUser();
        if (!user) return { status: 403, message: "Unauthorized" };

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true },
        });
        if (!dbUser) return { status: 404, message: "User not found" };

        await client.notification.deleteMany({
            where: {
                id: notificationId,
                userId: dbUser.id,
            },
        });

        return { status: 200, message: "Notification dismissed" };
    } catch (error: any) {
        return { status: 500, message: error.message || "Failed to dismiss notification" };
    }
};

export const clearAllNotifications = async () => {
    try {
        const user = await currentUser();
        if (!user) return { status: 403, message: "Unauthorized" };

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true },
        });
        if (!dbUser) return { status: 404, message: "User not found" };

        await client.notification.deleteMany({
            where: {
                userId: dbUser.id,
            },
        });

        return { status: 200, message: "All notifications cleared" };
    } catch (error: any) {
        return { status: 500, message: error.message || "Failed to clear notifications" };
    }
};

export const searchUsers = async (query: string) => {
    try {
        const user = await currentUser()
        if (!user) {
            return {
                status: 403,
                message: "Unauthorized ! User not found"
            }
        }

        const users = await client.user.findMany({
            where: {
                OR: [
                    { firstname: { contains: query } },
                    { email: { contains: query } },
                    { lastname: { contains: query } }
                ],
                NOT: [{ clerkid: user.id }],
            },
            select: {
                id: true,
                subscription: {
                    select: {
                        plan: true,
                    },
                },
                firstname: true,
                lastname: true,
                image: true,
                email: true,
            },
        })

        if (users && users.length > 0) {
            return { status: 200, data: users }
        }

        return { status: 404, data: undefined }
    } catch (error) {
        return { status: 500, data: undefined }
    }
}

export const getPaymentInfo = async () => {
    try {
        const user = await currentUser()
        if (!user) {
            return {
                status: 403,
                data: null,
                message: "Unauthorized!, user not found"
            }
        }

        const paymentInfo = await client.user.findUnique({
            where: {
                clerkid: user.id,
            },
            select: {
                subscription: {
                    select: {
                        plan: true,
                        customerId: true,
                        updatedAt: true,
                    },
                },
            },
        })

        if (paymentInfo) {
            return {
                status: 200,
                data: paymentInfo,
                message: "Payment info fetch successfully"
            }
        }

        return {
            status: 404,
            data: null,
            message: "no payment info found"
        }
    } catch (error) {
        return {
            status: 500,
            data: null,
            message: "Oops! something went wrong"
        }
    }

}

export const getFirstView = async () => {
    try {
        const user = await currentUser()
        if (!user) return {
            status: 403,
            data: false
        }
        const userData = await client.user.findUnique({
            where: {
                clerkid: user.id,
            },
            select: {
                firstView: true,
            },
        })

        if (userData) {
            return {
                status: 200,
                data: userData.firstView
            }
        }

        return {
            status: 400,
            data: false
        }
    } catch (error) {
        return {
            status: 500,
            data: false
        }
    }
}

export const enableFirstView = async (state: boolean) => {
    try {
        const user = await currentUser()
        if (!user) return {
            status: 403,
            data: "Unauthorized! user not found"
        }

        const view = await client.user.update({
            where: {
                clerkid: user.id,
            },
            data: {
                firstView: state,
            },
        })

        if (view) {
            return { status: 200, data: "Setting updated" }
        }
        return {
            status: 400,
            data: "Setting not updated"
        }
    } catch (error) {
        return {
            status: 500,
            data: "Oops! something went wrong"
        }
    }
}

export const getUserProfile = async () => {
    try {
        const user = await currentUser()
        if (!user) {
            return {
                status: 403,
                data: "Unauthorized!"
            }
        }
        const profileIdAndImage = await client.user.findUnique({
            where: {
                clerkid: user.id,
            },
            select: {
                image: true,
                id: true,
            },
        })

        if (profileIdAndImage) return {
            status: 200,
            data: profileIdAndImage
        }
        return {
            status: 400,
            data: null
        }
    } catch (error) {
        return {
            status: 500,
            data: null
        }
    }
}

export const getVideoComments = async (id: string) => {
    try {
        if (!id || typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim())) {
            return { status: 200, data: [] }
        }

        const user = await currentUser()
        let currentDbUserId: string | null = null
        if (user) {
            const dbUser = await client.user.findUnique({
                where: { clerkid: user.id },
                select: { id: true }
            })
            if (dbUser) currentDbUserId = dbUser.id
        }

        // Fetch video and workspace members to determine roles
        const video = await client.video.findUnique({
            where: { id },
            select: {
                userId: true,
                workSpaceId: true,
                WorkSpace: {
                    select: {
                        userId: true,
                        members: {
                            select: { userId: true }
                        }
                    }
                }
            }
        })

        const ownerId = video?.userId || video?.WorkSpace?.userId || null
        const memberIds = new Set(
            (video?.WorkSpace?.members?.map((m: { userId: string | null }) => m.userId).filter(Boolean) as string[]) || []
        )

        const getAuthorRole = (userId: string | null | undefined): 'Owner' | 'Collaborator' | 'Guest' => {
            if (!userId) return 'Guest'
            if (userId === ownerId) return 'Owner'
            if (memberIds.has(userId)) return 'Collaborator'
            return 'Guest'
        }

        const comments = await client.comment.findMany({
            where: {
                OR: [{ videoId: id }, { commentId: id }],
                commentId: null,
            },
            orderBy: { createdAt: 'desc' },
            include: {
                reactions: {
                    select: {
                        id: true,
                        emoji: true,
                        userId: true,
                    }
                },
                reply: {
                    orderBy: { createdAt: 'asc' },
                    include: {
                        User: true,
                        reactions: {
                            select: {
                                id: true,
                                emoji: true,
                                userId: true,
                            }
                        },
                        reply: {
                            orderBy: { createdAt: 'asc' },
                            include: {
                                User: true,
                                reactions: {
                                    select: {
                                        id: true,
                                        emoji: true,
                                        userId: true,
                                    }
                                }
                            }
                        }
                    },
                },
                User: true,
            },
        })

        const allowedEmojis = ['👍', '❤️', '🎉', '🚀']

        const formatReplies = (replies: any[]): any[] => {
            return (replies || []).map((r: any) => ({
                ...r,
                authorRole: getAuthorRole(r.userId),
                isAuthor: currentDbUserId ? r.userId === currentDbUserId : false,
                canDelete: currentDbUserId ? (r.userId === currentDbUserId || currentDbUserId === ownerId) : false,
                reactionCounts: allowedEmojis.map(emoji => ({
                    emoji,
                    count: (r.reactions || []).filter((re: any) => re.emoji === emoji).length,
                    userReacted: currentDbUserId ? (r.reactions || []).some((re: any) => re.emoji === emoji && re.userId === currentDbUserId) : false,
                })),
                reply: formatReplies(r.reply || []),
            }))
        }

        const formatted = comments.map((c: any) => ({
            ...c,
            authorRole: getAuthorRole(c.userId),
            isAuthor: currentDbUserId ? c.userId === currentDbUserId : false,
            canDelete: currentDbUserId ? (c.userId === currentDbUserId || currentDbUserId === ownerId) : false,
            reactionCounts: allowedEmojis.map(emoji => ({
                emoji,
                count: (c.reactions || []).filter((r: any) => r.emoji === emoji).length,
                userReacted: currentDbUserId ? (c.reactions || []).some((r: any) => r.emoji === emoji && r.userId === currentDbUserId) : false,
            })),
            reply: formatReplies(c.reply || []),
        }))

        return { status: 200, data: formatted, currentUserId: currentDbUserId }
    } catch (error) {
        return { status: 500, data: [] }
    }
}

export const editComment = async (commentId: string, newText: string) => {
    try {
        const user = await currentUser()
        if (!user) return { status: 401, data: 'Unauthorized' }
        if (!newText || !newText.trim()) return { status: 400, data: 'Comment cannot be empty' }

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true }
        })
        if (!dbUser) return { status: 404, data: 'User not found' }

        const existing = await client.comment.findUnique({
            where: { id: commentId },
            select: { userId: true }
        })
        if (!existing) return { status: 404, data: 'Comment not found' }
        if (existing.userId !== dbUser.id) return { status: 403, data: 'Forbidden' }

        await client.comment.update({
            where: { id: commentId },
            data: { comment: newText.trim() }
        })
        return { status: 200, data: 'Comment updated' }
    } catch (error) {
        return { status: 500, data: 'Failed to edit comment' }
    }
}

export const deleteComment = async (commentId: string) => {
    try {
        const user = await currentUser()
        if (!user) return { status: 401, data: 'Unauthorized' }

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true }
        })
        if (!dbUser) return { status: 404, data: 'User not found' }

        const existing = await client.comment.findUnique({
            where: { id: commentId },
            include: {
                Video: {
                    select: {
                        userId: true,
                        WorkSpace: { select: { userId: true } }
                    }
                }
            }
        })
        if (!existing) return { status: 404, data: 'Comment not found' }

        const isAuthor = existing.userId === dbUser.id
        const isVideoOwner = existing.Video?.userId === dbUser.id || existing.Video?.WorkSpace?.userId === dbUser.id

        if (!isAuthor && !isVideoOwner) {
            return { status: 403, data: 'Forbidden' }
        }

        await client.comment.delete({
            where: { id: commentId }
        })
        return { status: 200, data: 'Comment deleted' }
    } catch (error) {
        return { status: 500, data: 'Failed to delete comment' }
    }
}

export const toggleCommentReaction = async (commentId: string, emoji: string) => {
    try {
        const user = await currentUser()
        if (!user) return { status: 401, data: 'Unauthorized' }

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true }
        })
        if (!dbUser) return { status: 404, data: 'User not found' }

        const existing = await client.reaction.findFirst({
            where: {
                commentId,
                userId: dbUser.id,
                emoji,
            }
        })

        if (existing) {
            await client.reaction.delete({
                where: { id: existing.id }
            })
            return { status: 200, data: 'Reaction removed', reacted: false }
        } else {
            await client.reaction.create({
                data: {
                    commentId,
                    userId: dbUser.id,
                    emoji,
                }
            })
            return { status: 200, data: 'Reaction added', reacted: true }
        }
    } catch (error) {
        return { status: 500, data: 'Failed to toggle reaction' }
    }
}

export const getVideoReactions = async (videoId: string) => {
    try {
        if (!videoId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(videoId.trim())) {
            return { status: 200, data: [] }
        }
        const user = await currentUser()
        let currentDbUserId: string | null = null
        if (user) {
            const dbUser = await client.user.findUnique({
                where: { clerkid: user.id },
                select: { id: true }
            })
            if (dbUser) currentDbUserId = dbUser.id
        }

        const reactions = await client.reaction.findMany({
            where: {
                videoId,
                commentId: null,
            },
            select: {
                id: true,
                emoji: true,
                userId: true,
            }
        })

        const emojis = ['👍', '❤️', '🎉', '🚀']
        const result = emojis.map(emoji => ({
            emoji,
            count: reactions.filter(r => r.emoji === emoji).length,
            userReacted: currentDbUserId ? reactions.some(r => r.emoji === emoji && r.userId === currentDbUserId) : false,
        }))

        return { status: 200, data: result }
    } catch (error) {
        return { status: 500, data: [] }
    }
}

export const toggleVideoReaction = async (videoId: string, emoji: string) => {
    try {
        const user = await currentUser()
        if (!user) return { status: 401, data: 'Unauthorized' }

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true }
        })
        if (!dbUser) return { status: 404, data: 'User not found' }

        const existing = await client.reaction.findFirst({
            where: {
                videoId,
                commentId: null,
                userId: dbUser.id,
                emoji,
            }
        })

        if (existing) {
            await client.reaction.delete({
                where: { id: existing.id }
            })
            return { status: 200, data: 'Reaction removed', reacted: false }
        } else {
            await client.reaction.create({
                data: {
                    videoId,
                    userId: dbUser.id,
                    emoji,
                }
            })
            return { status: 200, data: 'Reaction added', reacted: true }
        }
    } catch (error) {
        return { status: 500, data: 'Failed to toggle reaction' }
    }
}

export const createCommentAndReply = async (
    userId: string,
    comment: string,
    videoId: string,
    commentId?: string | undefined
) => {
    try {
        if (commentId) {
            const reply = await client.comment.update({
                where: {
                    id: commentId,
                },
                data: {
                    reply: {
                        create: {
                            comment,
                            userId,
                            videoId,
                        },
                    },
                },
            })
            if (reply) {
                return { status: 200, data: 'Reply posted' }
            }
        }

        const newComment = await client.video.update({
            where: {
                id: videoId,
            },
            data: {
                Comment: {
                    create: {
                        comment,
                        userId,
                    },
                },
            },
        })
        if (newComment) return { status: 200, data: 'New comment added' }
    } catch (error) {
        return { status: 400 }
    }
}

export const inviteMembers = async (
    workspaceId: string,
    receiverId: string,
    email: string,
    role: string = 'MEMBER'
) => {
    try {
        // Check for authenticated user
        const user = await currentUser();
        if (!user) {
            return { status: 403, data: "Unauthorized! No user found" };
        }

        // Fetch sender information
        const senderInfo = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { firstname: true, lastname: true, id: true, email: true },
        });
        if (!senderInfo?.id) {
            return { status: 404, data: "Sender not found" };
        }

        // Verify workspace existence
        const workspace = await client.workSpace.findUnique({
            where: { id: workspaceId },
            select: { name: true, userId: true },
        });
        if (!workspace) {
            return { status: 404, data: "Workspace not found" };
        }

        const normalizedEmail = (email || '').trim().toLowerCase();
        if (!normalizedEmail || !normalizedEmail.includes('@')) {
            return { status: 400, data: "Please provide a valid email address" };
        }

        // Validate receiverId if provided as UUID
        const isValidReceiverUuid = Boolean(
            receiverId &&
            typeof receiverId === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(receiverId.trim())
        );

        let receiverInfo: { id: string; email: string } | null = null;
        if (isValidReceiverUuid) {
            receiverInfo = await client.user.findUnique({
                where: { id: receiverId.trim() },
                select: { id: true, email: true },
            });
        }

        // If not found by receiverId UUID, lookup registered user by email
        if (!receiverInfo) {
            receiverInfo = await client.user.findFirst({
                where: {
                    email: {
                        equals: normalizedEmail,
                        mode: 'insensitive',
                    },
                },
                select: { id: true, email: true },
            });
        }

        // Prevent inviting yourself
        if (receiverInfo && receiverInfo.id === senderInfo.id) {
            return { status: 400, data: "You cannot invite yourself to your own workspace" };
        }
        if (senderInfo.email?.toLowerCase() === normalizedEmail) {
            return { status: 400, data: "You cannot invite yourself to your own workspace" };
        }

        // Check if user is already workspace owner or member
        if (receiverInfo) {
            if (workspace.userId === receiverInfo.id) {
                return { status: 400, data: "This user is already the owner of this workspace" };
            }

            const existingMember = await client.member.findFirst({
                where: {
                    workSpaceId: workspaceId,
                    userId: receiverInfo.id,
                },
            });
            if (existingMember) {
                return { status: 400, data: "User is already an active member of this workspace" };
            }
        }

        // Check if an unaccepted invite already exists for this email or user
        const existingInvite = await client.invite.findFirst({
            where: {
                workSpaceId: workspaceId,
                accepted: false,
                OR: [
                    ...(receiverInfo ? [{ recieverId: receiverInfo.id }] : []),
                    { content: { contains: normalizedEmail } },
                ],
            },
        });
        if (existingInvite) {
            return { status: 400, data: "An invitation is already pending for this email" };
        }

        // Create invitation record (recieverId is nullable in schema)
        const invitation = await client.invite.create({
            data: {
                senderId: senderInfo.id,
                recieverId: receiverInfo?.id || null,
                workSpaceId: workspaceId,
                role: role || 'MEMBER',
                content: `You are invited to join ${workspace.name} Workspace as ${role || 'Member'}, Click accept to confirm. (${normalizedEmail})`,
            },
            select: { id: true },
        });

        if (!invitation) {
            return { status: 400, data: "Invitation creation failed" };
        }

        // Update notification for sender
        try {
            await client.user.update({
                where: { clerkid: user.id },
                data: {
                    notification: {
                        create: {
                            content: `${senderInfo.firstname || ''} ${senderInfo.lastname || ''} invited ${normalizedEmail} to join ${workspace.name}.`.trim(),
                        },
                    },
                },
            });
        } catch (notifErr: any) {
            console.warn("Notification creation notice:", notifErr?.message);
        }

        // Send invitation email safely (do not fail invitation if email provider fails)
        try {
            const hostUrl = process.env.NEXT_PUBLIC_HOST_URL || "http://localhost:3000";
            const { transporter, mailOptions } = await sendEmail(
                normalizedEmail,
                `Invitation to join ${workspace.name} on Opal`,
                `You are invited to join ${workspace.name} Workspace. Click accept to confirm.`,
                `<div style="font-family: sans-serif; padding: 20px; color: #111;">
                  <h2>You've been invited!</h2>
                  <p>${senderInfo.firstname || 'A colleague'} invited you to join the <strong>${workspace.name}</strong> workspace on Opal as a <strong>${role || 'Member'}</strong>.</p>
                  <div style="margin-top: 24px;">
                    <a href="${hostUrl}/invite/${invitation.id}" style="background-color: #9333ea; color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Accept Invitation</a>
                  </div>
                </div>`
            );

            if (transporter && mailOptions) {
                transporter.sendMail(mailOptions, (error, info) => {
                    if (error) {
                        console.log("Email delivery notice (non-fatal):", error.message);
                    } else {
                        console.log("✅ Email sent successfully:", info.response);
                    }
                });
            }
        } catch (mailErr: any) {
            console.warn("Email dispatch notice (non-fatal):", mailErr?.message);
        }

        return { status: 200, data: "Invite sent" };

    } catch (error: any) {
        console.error("❗Invite Members Error:", error?.message || error);
        return { status: 500, data: "Oops! Something went wrong" };
    }
};


export const acceptInvite = async (inviteId: string) => {
    try {
        const user = await currentUser();
        if (!user) {
            return { status: 403, message: "Unauthorized" };
        }

        const dbUser = await client.user.findUnique({
            where: { clerkid: user.id },
            select: { id: true, email: true },
        });
        if (!dbUser) {
            return { status: 404, message: "User not found" };
        }

        const invitation = await client.invite.findUnique({
            where: {
                id: inviteId,
            },
            select: {
                id: true,
                workSpaceId: true,
                role: true,
                accepted: true,
                recieverId: true,
                content: true,
                reciever: {
                    select: {
                        id: true,
                        clerkid: true,
                        email: true,
                    },
                },
            },
        });

        if (!invitation) {
            return { status: 404, message: "Invitation not found" };
        }

        if (invitation.accepted) {
            return { status: 200, message: "Invitation already accepted", workSpaceId: invitation.workSpaceId };
        }

        // If reciever was specified, verify it matches the current user
        if (invitation.recieverId && invitation.reciever) {
            if (invitation.reciever.clerkid !== user.id && invitation.recieverId !== dbUser.id) {
                return { status: 401, message: "This invitation was sent to a different account" };
            }
        }

        // Check if user is already a member
        const existingMember = await client.member.findFirst({
            where: {
                workSpaceId: invitation.workSpaceId,
                userId: dbUser.id,
            },
        });

        if (existingMember) {
            await client.invite.update({
                where: { id: inviteId },
                data: { accepted: true, recieverId: dbUser.id },
            });
            return { status: 200, message: "Already a member of this workspace", workSpaceId: invitation.workSpaceId };
        }

        const acceptInviteUpdate = client.invite.update({
            where: {
                id: inviteId,
            },
            data: {
                accepted: true,
                recieverId: dbUser.id,
            },
        });

        const updateMember = client.user.update({
            where: {
                id: dbUser.id,
            },
            data: {
                members: {
                    create: {
                        workSpaceId: invitation.workSpaceId,
                        role: invitation.role || 'MEMBER',
                    },
                },
            },
        });

        const membersTransaction = await client.$transaction([
            acceptInviteUpdate,
            updateMember,
        ]);

        if (membersTransaction) {
            return { status: 200, message: "Invitation accepted", workSpaceId: invitation.workSpaceId };
        }
        return { status: 400, message: "Failed to accept invitation" };
    } catch (error: any) {
        console.error("❗Accept Invite Error:", error?.message || error);
        return { status: 500, message: "Failed to accept invitation" };
    }
};

export const completeSubscription = async (session_id?: string) => {
    try {
        const user = await currentUser();
        if (!user) return { status: 404, message: "User not found" };

        const dbUser = await client.user.findUnique({
            where: {
                clerkid: user.id,
            },
            select: {
                subscription: {
                    select: {
                        plan: true,
                        customerId: true,
                        updatedAt: true,
                    },
                },
            },
        });

        const isPro = dbUser?.subscription?.plan === "PRO";
        return {
            status: 200,
            isPro,
            plan: dbUser?.subscription?.plan || "FREE",
            customerId: dbUser?.subscription?.customerId || null,
            message: isPro ? "Subscription active" : "Subscription pending confirmation",
        };
    } catch (error: any) {
        return { status: 500, isPro: false, message: error?.message || "Error checking subscription" };
    }
};