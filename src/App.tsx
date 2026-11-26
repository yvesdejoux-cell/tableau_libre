import Board from "./components/Board/Board";
import AppDialog from "./components/Dialog/AppDialog";
import FileMenu from "./components/FileMenu/FileMenu";
import FloatingToolbar from "./components/Toolbar/FloatingToolbar";
import PageArrows from "./components/PageSorter/PageArrows";
import PageSorter from "./components/PageSorter/PageSorter";
import TextEditor from "./components/Text/TextEditor";
import Chronometer from "./components/Timer/Chronometer";
import Unicorn from "./components/Unicorn/Unicorn";
import WidgetsLayer from "./components/Widgets/WidgetsLayer";
import ZoomControls from "./components/Zoom/ZoomControls";
import { useAutosave } from "./hooks/useAutosave";
import { useFileShortcuts } from "./hooks/useFileShortcuts";
import { useSessionLifecycle } from "./hooks/useSessionLifecycle";
import { useStartup } from "./hooks/useStartup";
import { useEffect } from "react";
import { CaptureOverlay, HiddenBar, ModeNotice, WindowButtons } from "./components/Mode/ModeControls";
import { startPassthroughSync } from "./lib/displayMode";
import { useModeStore } from "./store/useModeStore";

export default function App() {
  useSessionLifecycle();
  useFileShortcuts();
  useAutosave();
  useStartup();
  useEffect(startPassthroughSync, []);
  const hidden = useModeStore((s) => s.mode === "hidden");
  const uiHidden = useModeStore((s) => s.uiHidden);

  // Mode caché : fond transparent, on voit le bureau ; seuls les outils et les annotations s'affichent
  return (
    <div className={`relative h-full w-full overflow-hidden ${hidden ? "bg-transparent" : "bg-slate-100"}`}>
      <Board />
      {!uiHidden && (
        <>
          <WidgetsLayer />
          {!hidden && (
            <>
              <PageArrows />
              <PageSorter />
              <FileMenu />
              <ZoomControls />
              <WindowButtons />
            </>
          )}
          {hidden && <HiddenBar />}
          <FloatingToolbar />
          <Chronometer />
          <TextEditor />
          <ModeNotice />
        </>
      )}
      <Unicorn />
      <CaptureOverlay />
      <AppDialog />
    </div>
  );
}
