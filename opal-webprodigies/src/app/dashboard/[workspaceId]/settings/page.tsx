"use client"

import { enableFirstView, getFirstView } from '@/actions/user'
import { DarkMode } from '@/components/theme-placeholders/darkmode'
import { LightMode } from '@/components/theme-placeholders/lightmode'
import { SystemMode } from '@/components/theme-placeholders/systemmode'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import WorkspaceMembers from '@/components/global/workspace-members'
import { cn } from '@/lib/utils'
import { useTheme } from 'next-themes'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Users, Sliders, Moon, Shield } from 'lucide-react'

type Props = {
  params: {
    workspaceId: string
  }
}

const SettingsPage = ({ params }: Props) => {
  const { workspaceId } = params
  const [firstView, setFirstView] = useState<undefined | boolean>(undefined)
  const { setTheme, theme } = useTheme()

  useEffect(() => {
    if (firstView !== undefined) return
    const fetchData = async () => {
      const response = await getFirstView()
      if (response.status === 200) setFirstView(response.data)
    }
    fetchData()
  }, [firstView])

  const switchState = async (checked: boolean) => {
    const view = await enableFirstView(checked)
    if (view) {
      toast(view.status === 200 ? "Success" : "Failed", {
        description: view.data,
      })
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          Workspace Settings
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure workspace team members, access roles, and platform preferences.
        </p>
      </div>

      <Tabs defaultValue="members" className="w-full">
        <TabsList className="bg-muted/60 border border-border p-1 rounded-xl mb-6 flex h-auto">
          <TabsTrigger
            value="members"
            className="flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-purple-600 data-[state=active]:text-white text-muted-foreground transition"
          >
            <Users size={15} />
            Members & Permissions
          </TabsTrigger>
          <TabsTrigger
            value="general"
            className="flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-purple-600 data-[state=active]:text-white text-muted-foreground transition"
          >
            <Sliders size={15} />
            General & Sharing
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Members & Permissions */}
        <TabsContent value="members" className="focus-visible:outline-none">
          <WorkspaceMembers workspaceId={workspaceId} />
        </TabsContent>

        {/* Tab 2: General & Video Sharing */}
        <TabsContent value="general" className="focus-visible:outline-none flex flex-col gap-8">
          {/* Appearance Section */}
          <div className="p-6 rounded-2xl bg-card border border-border shadow-sm flex flex-col gap-4">
            <div>
              <h3 className="text-lg font-semibold text-foreground">Appearance & Theme</h3>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Choose how Opal looks to you across your sessions.
              </p>
            </div>

            <div className="flex lg:flex-row flex-col items-start gap-5 pt-2">
              <div
                className={cn(
                  'rounded-2xl overflow-hidden cursor-pointer border-4 border-transparent transition hover:opacity-90',
                  theme === 'system' && 'border-purple-600 shadow-md shadow-purple-600/20'
                )}
                onClick={() => setTheme('system')}
              >
                <SystemMode />
              </div>
              <div
                className={cn(
                  'rounded-2xl overflow-hidden cursor-pointer border-4 border-transparent transition hover:opacity-90',
                  theme === 'light' && 'border-purple-600 shadow-md shadow-purple-600/20'
                )}
                onClick={() => setTheme('light')}
              >
                <LightMode />
              </div>
              <div
                className={cn(
                  'rounded-2xl overflow-hidden cursor-pointer border-4 border-transparent transition hover:opacity-90',
                  theme === 'dark' && 'border-purple-600 shadow-md shadow-purple-600/20'
                )}
                onClick={() => setTheme('dark')}
              >
                <DarkMode />
              </div>
            </div>
          </div>

          {/* Video Sharing & Outreach */}
          <div className="p-6 rounded-2xl bg-card border border-border shadow-sm flex flex-col gap-4">
            <div>
              <h3 className="text-lg font-semibold text-foreground">Video Outreach & Notifications</h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Enabling this feature will trigger a real-time notification whenever someone watches your video for the first time.
              </p>
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-muted/40 border border-border mt-2">
              <div className="flex flex-col">
                <span className="text-sm font-medium text-foreground">First View Alerts</span>
                <span className="text-xs text-muted-foreground">Notify me when a client or teammate opens my video link</span>
              </div>
              <Switch
                onCheckedChange={switchState}
                disabled={firstView === undefined}
                checked={firstView}
                onClick={() => setFirstView(!firstView)}
              />
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default SettingsPage
