import { Suspense, lazy, useEffect, useState } from "react";
import type { RuntimeTemplate } from "../shared/contracts";
import { parseLegalPath, type LegalDocId } from "../shared/legal-config";
import { generateRoomId, parseRoomPath } from "../shared/room-id";
import { LandingView } from "./components/LandingView";

const LegalView = lazy(() =>
  import("./components/LegalView").then((m) => ({ default: m.LegalView }))
);
const RoomView = lazy(() =>
  import("./components/RoomView").then((m) => ({ default: m.RoomView }))
);

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [selectedTemplate, setSelectedTemplate] =
    useState<RuntimeTemplate>("python");
  const [createdTemplatesByRoom, setCreatedTemplatesByRoom] = useState<
    Map<string, RuntimeTemplate>
  >(() => new Map());

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const activeRoomId = parseRoomPath(pathname);
  const activeLegalDoc = activeRoomId ? null : parseLegalPath(pathname);

  useEffect(() => {
    if (activeLegalDoc === "terms") {
      document.title = "Terms of Service · WispRoom";
    } else if (activeLegalDoc === "privacy") {
      document.title = "Privacy Policy · WispRoom";
    } else {
      document.title = "WispRoom · Browser-based interview IDE";
    }
  }, [activeLegalDoc]);

  const handleCreateRoom = () => {
    const newRoomId = generateRoomId();
    setCreatedTemplatesByRoom((prev) => {
      const next = new Map(prev);
      next.set(newRoomId, selectedTemplate);
      return next;
    });
    const nextPath = `/r/${newRoomId}`;
    window.history.pushState({}, "", nextPath);
    setPathname(nextPath);
  };

  const handleNavigateHome = () => {
    window.history.pushState({}, "", "/");
    setPathname("/");
  };

  const handleNavigateLegal = (doc: LegalDocId) => {
    const nextPath = `/${doc}`;
    window.history.pushState({}, "", nextPath);
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const handleJoinRoom = (roomId: string) => {
    const nextPath = `/r/${roomId}`;
    window.history.pushState({}, "", nextPath);
    setPathname(nextPath);
  };

  if (activeRoomId) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#07090d]" aria-busy="true" />}>
        <RoomView
          key={activeRoomId}
          roomId={activeRoomId}
          initialTemplate={createdTemplatesByRoom.get(activeRoomId)}
          onNavigateHome={handleNavigateHome}
        />
      </Suspense>
    );
  }

  if (activeLegalDoc) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#07090d]" aria-busy="true" />}>
        <LegalView
          activeDoc={activeLegalDoc}
          onSelectDoc={handleNavigateLegal}
          onNavigateHome={handleNavigateHome}
        />
      </Suspense>
    );
  }

  return (
    <LandingView
      selectedTemplate={selectedTemplate}
      onSelectTemplate={setSelectedTemplate}
      onCreateRoom={handleCreateRoom}
      onJoinRoom={handleJoinRoom}
      onNavigateLegal={handleNavigateLegal}
    />
  );
}
