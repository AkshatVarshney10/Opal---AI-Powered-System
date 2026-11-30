export type WorkspaceProps = {
  data: {
    subscription: {
      plan: 'FREE' | 'PRO'
    } | null
    workspace: {
      id: string
      name: string
      type: 'PUBLIC' | 'PERSONAL'
    }[]
    members: {
      WorkSpace: {
        id: string
        name: string
        type: 'PUBLIC' | 'PERSONAL'
      }
    }[]
  }
}

export type NotificationProps = {
  status: number
  data: {
    _count: {
      notification: number
    }
    unreadCount?: number
    notification?: {
      id: string
      userId: string | null
      content: string
      read?: boolean
      createdAt?: Date
    }[]
  }
}

export type FolderProps = {
  status: number
  data: {
    name: string
    _count: {
      videos: number
    }
  }
}

export type VideosProps = {
  status: number
  data: {
    User: {
      firstname: string | null
      lastname: string | null
      image: string | null
    } | null
    id: string
    processing: boolean
    Folder: {
      id: string
      name: string
    } | null
    createdAt: Date
    title: string | null
    source: string
    thumbnail?: string | null
    cloudFrontUrl?: string | null
    archived?: boolean
  }[]
}

export type VideoProps = {
  status: number
  data: {
    User: {
      firstname: string | null
      lastname: string | null
      image: string | null
      clerkId: string
      trial: boolean
      subscription: {
        plan: 'PRO' | 'FREE'
      } | null
    } | null
    title: string | null
    description: string | null
    source: string
    views: number
    createdAt: Date
    processing: boolean
    summery: string | null
    summary?: string | null
    transcript?: string | null
    thumbnail?: string | null
    cloudFrontUrl?: string | null
    archived?: boolean
  }
  author: boolean
}

export type EmojiReactionCount = {
  emoji: string
  count: number
  userReacted: boolean
}

export type CommentRepliesProps = {
  id: string
  comment: string
  createdAt: Date
  commentId: string | null
  userId: string | null
  videoId: string | null
  authorRole?: 'Owner' | 'Collaborator' | 'Guest'
  isAuthor?: boolean
  canDelete?: boolean
  reactionCounts?: EmojiReactionCount[]
  reply?: CommentRepliesProps[]
  User: {
    id: string
    email: string
    firstname: string | null
    lastname: string | null
    createdAt: Date
    clerkid: string
    image: string | null
    trial: boolean
    firstView: boolean
  } | null
}

export type VideoCommentItem = {
  id: string
  comment: string
  createdAt: Date
  commentId: string | null
  userId: string | null
  videoId: string | null
  authorRole?: 'Owner' | 'Collaborator' | 'Guest'
  isAuthor?: boolean
  canDelete?: boolean
  reactionCounts?: EmojiReactionCount[]
  reply: CommentRepliesProps[]
  User: {
    id: string
    email: string
    firstname: string | null
    lastname: string | null
    createdAt: Date
    clerkid: string
    image: string | null
    trial: boolean
    firstView: boolean
  } | null
}

export type VideoCommentProps = {
  data: VideoCommentItem[]
  currentUserId?: string | null
}
