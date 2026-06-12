// RichTextEditor — WYSIWYG article body editor (TipTap).
//
// Used by NewsForm for `news.body`, stored as HTML. Constrained schema:
//   headings H2/H3/H4 (NO H1 — that's the article title), bold, italic,
//   bullet/ordered lists, blockquote, links (http/https/mailto/tel only) and
//   inline images chosen from the Media Library (stored as absolute media URL).
//
// SECURITY: the authoritative XSS boundary is RENDER-SIDE — build.py
// _sanitize_html() (static article pages) and sanitizeHtml() in the generated
// client bridge (the /news/articolo fallback). Both re-serialize the stored
// HTML through the SAME tag/attr allowlist as this editor's schema. So even a
// row written by a raw API call (bypassing this editor) renders safely.

import { useState, useEffect } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { PickerDialog } from "./ImagePicker";
import { mediaUrl } from "../lib/media";

interface Props {
  value: string;
  onChange: (html: string) => void;
}

function Btn({ editor, active, onClick, title, children }: {
  editor: Editor | null; active?: boolean; onClick: () => void; title: string; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={active ? "primary" : "ghost"}
      title={title}
      disabled={!editor}
      onMouseDown={e => e.preventDefault() /* keep selection */}
      onClick={onClick}
      style={{ padding: "4px 9px", fontSize: 13, lineHeight: 1.4, minWidth: 0 }}
    >
      {children}
    </button>
  );
}

export default function RichTextEditor({ value, onChange }: Props) {
  const [pickImg, setPickImg] = useState(false);

  // NewsForm gates rendering on `loading`, so this mounts only AFTER the body
  // is loaded — initial `content` is the correct value with no reactive sync
  // (which would fight the cursor / loop with onUpdate).
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] } }),
      Link.configure({ openOnClick: false, autolink: true, protocols: ["http", "https", "mailto", "tel"] }),
      Image.configure({ inline: false, allowBase64: false }),
    ],
    content: value || "",
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });

  // Sync controllato per i valori che cambiano DALL'ESTERNO (es. il bottone
  // "✨ Traduci con AI" del pannello traduzione, o il cambio articolo/lingua).
  // La guardia `value !== editor.getHTML()` evita il loop col proprio onUpdate
  // (quando l'utente digita, value === getHTML → niente setContent → niente
  // salto del cursore); `false` = non emettere update.
  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value || "", false);
    }
  }, [value, editor]);

  function setLink() {
    if (!editor) return;
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("URL del link (vuoto per rimuovere):", prev || "https://");
    if (url === null) return;
    if (url.trim() === "") { editor.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  }

  return (
    <div className="rte">
      <style>{`
        .rte { border: 1px solid var(--line, #d8d8d8); border-radius: var(--radius-sm, 8px); overflow: hidden; }
        .rte__bar { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px; border-bottom: 1px solid var(--line, #d8d8d8); background: var(--bg, #f7f7f5); }
        .rte__bar .sep { width: 1px; background: var(--line, #ddd); margin: 2px 3px; }
        .rte .ProseMirror { min-height: 220px; max-height: 480px; overflow-y: auto; padding: 12px 14px; outline: none; font-size: 15px; line-height: 1.6; }
        .rte .ProseMirror:focus { outline: none; }
        .rte .ProseMirror h2 { font-size: 1.4rem; margin: 1rem 0 .4rem; }
        .rte .ProseMirror h3 { font-size: 1.2rem; margin: .9rem 0 .35rem; }
        .rte .ProseMirror h4 { font-size: 1.05rem; margin: .8rem 0 .3rem; }
        .rte .ProseMirror img { max-width: 100%; height: auto; border-radius: 8px; }
        .rte .ProseMirror blockquote { border-left: 3px solid var(--green, #205C16); margin: .8rem 0; padding-left: .8rem; color: #555; }
        .rte .ProseMirror p.is-editor-empty:first-child::before { content: "Scrivi il contenuto dell'articolo…"; color: #aaa; float: left; height: 0; pointer-events: none; }
      `}</style>
      <div className="rte__bar">
        <Btn editor={editor} active={editor?.isActive("heading", { level: 2 })} title="Titolo H2" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H2</Btn>
        <Btn editor={editor} active={editor?.isActive("heading", { level: 3 })} title="Titolo H3" onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>H3</Btn>
        <Btn editor={editor} active={editor?.isActive("heading", { level: 4 })} title="Titolo H4" onClick={() => editor?.chain().focus().toggleHeading({ level: 4 }).run()}>H4</Btn>
        <div className="sep" />
        <Btn editor={editor} active={editor?.isActive("bold")} title="Grassetto" onClick={() => editor?.chain().focus().toggleBold().run()}><b>B</b></Btn>
        <Btn editor={editor} active={editor?.isActive("italic")} title="Corsivo" onClick={() => editor?.chain().focus().toggleItalic().run()}><i>I</i></Btn>
        <div className="sep" />
        <Btn editor={editor} active={editor?.isActive("bulletList")} title="Elenco puntato" onClick={() => editor?.chain().focus().toggleBulletList().run()}>• Lista</Btn>
        <Btn editor={editor} active={editor?.isActive("orderedList")} title="Elenco numerato" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1. Lista</Btn>
        <Btn editor={editor} active={editor?.isActive("blockquote")} title="Citazione" onClick={() => editor?.chain().focus().toggleBlockquote().run()}>❝</Btn>
        <div className="sep" />
        <Btn editor={editor} active={editor?.isActive("link")} title="Link" onClick={setLink}>🔗</Btn>
        <Btn editor={editor} title="Immagine dalla libreria" onClick={() => setPickImg(true)}>🖼️</Btn>
      </div>
      <EditorContent editor={editor} />
      {pickImg && (
        <PickerDialog
          defaultTag="news"
          onClose={() => setPickImg(false)}
          onPick={(path) => {
            const src = mediaUrl(path);
            if (src) editor?.chain().focus().setImage({ src }).run();
            setPickImg(false);
          }}
        />
      )}
    </div>
  );
}
