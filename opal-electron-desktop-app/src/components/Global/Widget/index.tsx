import { ClerkLoading, SignedIn, useUser } from "@clerk/clerk-react";
import { Loader } from "../Loader";
import { useEffect, useState } from "react";
import { fetchUserProfile } from "@/lib/utils";
import { useMediaSources } from "@/hooks/useMediaSources";
import MediaConfiguration from "../MediaConfiguration";

const Widget = () => {
  const [profile, setProfile] = useState<{
    status: number;
    user:
      | ({
          subscription: {
            plan: "PRO" | "FREE";
          } | null;
          studio: {
            id: string;
            screen: string | null;
            mic: string | null;
            preset: "HD" | "SD";
            camera: string | null;
            userId: string;
            plan: "PRO" | "FREE";
          } | null;
        } & {
          id: string;
          email: string;
          firstName: string | null;
          lastName: string | null;
          createdAt: Date;
          clerkId: string;
        })
      | null;
  } | null>(null);

  const { user } = useUser();
  const { state, fetchMediaResources } = useMediaSources();

  useEffect(() => {
    if (user && user.id) {
      let isMounted = true;

      fetchUserProfile(user.id)
        .then((res) => {
          if (!isMounted) return;
          if (res && res.user) {
            setProfile(res);
          } else {
            throw new Error("Invalid response format");
          }
        })
        .catch((err) => {
          console.warn("Backend profile load fallback activated:", err);
          if (!isMounted) return;
          // Fallback profile built from active Clerk credentials so user is never stuck on spinner
          setProfile({
            status: 200,
            user: {
              id: user.id,
              email: user.primaryEmailAddress?.emailAddress || "",
              firstName: user.firstName || "User",
              lastName: user.lastName || "",
              createdAt: new Date(),
              clerkId: user.id,
              subscription: { plan: "FREE" },
              studio: {
                id: user.id,
                screen: null,
                camera: null,
                mic: null,
                plan: "FREE",
                preset: "SD",
                userId: user.id,
              },
            },
          });
        });

      fetchMediaResources();

      return () => {
        isMounted = false;
      };
    }
  }, [user]);

  return (
    <div className="p-5">
      <ClerkLoading>
        <div className="h-full flex justify-center items-center py-20">
          <Loader />
        </div>
      </ClerkLoading>
      <SignedIn>
        {profile ? (
          //ts-ignore
          <MediaConfiguration state={state} user={profile?.user} />
        ) : (
          <div className="w-full h-full flex flex-col gap-3 justify-center items-center py-20">
            <Loader color="#fff" />
            <span className="text-xs text-neutral-400">Loading your profile...</span>
          </div>
        )}
      </SignedIn>
    </div>
  );
};

export default Widget;
