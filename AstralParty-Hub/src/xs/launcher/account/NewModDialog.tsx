import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  closeCreateProjectModal,
  createWorkshopProject,
  isPlatformAdmin,
  usePlatformAccount,
} from "../../../shared/platformAccountClient";
import {
  WORKSHOP_CATEGORIES,
  WORKSHOP_UPLOAD_CHANNEL_PRESETS,
  type WorkshopCategory,
} from "../../../shared/workshopClient";
import { Choice } from "../controls";
import "./account.css";

type Category = Exclude<WorkshopCategory, "all">;
type Visibility = "public" | "unlisted" | "private";

const DEFAULT_PLATFORMS = WORKSHOP_UPLOAD_CHANNEL_PRESETS[0].value;
const PAGE_ADDRESS = "astralparty-xingshu.lanxichaxu.cn/xingshu-hub/mod/";

/** 名字里能当网址用的部分；一个字母数字都没有时，给一个随机的。 */
function suggestSlug(name: string): string {
  const ascii = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  if (ascii.length >= 2) return ascii;
  return `mod-${Math.random().toString(36).slice(2, 8)}`;
}

function Form({ zh }: { zh: boolean }) {
  const navigate = useNavigate();
  const { user } = usePlatformAccount();
  const [category, setCategory] = useState<Category>("optimization");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [platforms, setPlatforms] = useState<string>(DEFAULT_PLATFORMS);
  const [description, setDescription] = useState("");
  const [withFile, setWithFile] = useState(false);
  const [version, setVersion] = useState("1.0.0");
  const [tags, setTags] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [archiveFile, setArchiveFile] = useState<File | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameInput.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) closeCreateProjectModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const created = await createWorkshopProject({
        category,
        name: name.trim(),
        slug: slug.trim() || suggestSlug(name),
        visibility,
        description: description.trim(),
        version: version.trim() || "1.0.0",
        platforms,
        tags: withFile ? tags : "",
        externalUrl: withFile ? externalUrl : "",
        archiveFile: withFile ? archiveFile : null,
        previewFile: withFile ? previewFile : null,
      });
      closeCreateProjectModal();
      navigate(`/mod/${encodeURIComponent(created.slug || created.id)}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };

  const categories = WORKSHOP_CATEGORIES.filter(
    (item) => item.id !== "all",
  ).map(
    (item) =>
      [item.id as Category, zh ? item.labelZh : item.labelEn] as [
        Category,
        string,
      ],
  );
  const owner = user?.displayName || user?.username || "";
  const reviewed = !isPlatformAdmin(user);

  return (
    <div
      className="xs-dialog-backdrop xs-dialog-backdrop--top"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy)
          closeCreateProjectModal();
      }}
    >
      <form
        className="xs-card xs-dialog xs-acct-auth"
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-labelledby="xs-newmod-title"
        onSubmit={(event) => void submit(event)}
      >
        <div className="xs-dialog-text">
          <h2 className="xs-h-page" id="xs-newmod-title">
            {zh ? "发一个新模组。" : "Publish a new mod."}
          </h2>
          <p className="xs-muted">
            {zh
              ? `先把模组的页面建好，发在${owner ? ` ${owner} ` : "你的账号"}名下；文件可以现在传，也可以建好以后再传。`
              : `Create the mod’s page under ${owner || "your account"} first. Files can be uploaded now or after the page exists.`}
            {reviewed &&
              (zh
                ? "新模组和新版本都要先过管理员审核，通过以后才会出现在工坊里。"
                : " New mods and new versions are reviewed by an admin before they appear in the workshop.")}
          </p>
        </div>

        <div className="xs-acct-fields">
          <div className="xs-newmod-group">
            <span>{zh ? "这是哪一类模组" : "What kind of mod this is"}</span>
            <Choice<Category>
              label={zh ? "这是哪一类模组" : "What kind of mod this is"}
              value={category}
              options={categories}
              disabled={busy}
              onChange={setCategory}
            />
          </div>
          <label>
            <span>{zh ? "名字" : "Name"}</span>
            <input
              className="xs-input"
              ref={nameInput}
              required
              minLength={2}
              maxLength={80}
              disabled={busy}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (!slugTouched) setSlug(suggestSlug(event.target.value));
              }}
            />
          </label>
          <label>
            <span>{zh ? "一两句话介绍它" : "A sentence or two about it"}</span>
            <textarea
              className="xs-input xs-acct-text"
              required
              minLength={4}
              maxLength={600}
              rows={3}
              disabled={busy}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label>
            <span>{zh ? "页面的网址" : "Page address"}</span>
            <span className="xs-newmod-slug">
              <span className="xs-muted">{PAGE_ADDRESS}</span>
              <input
                className="xs-input"
                required
                pattern="[a-z0-9][a-z0-9_\-]{1,48}"
                disabled={busy}
                value={slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(event.target.value.toLowerCase());
                }}
              />
            </span>
            <small>
              {zh
                ? "只能用小写字母、数字、连字符和下划线。"
                : "Lowercase letters, digits, hyphens and underscores only."}
            </small>
          </label>
          <div className="xs-newmod-group">
            <span>{zh ? "谁能看到" : "Who can see it"}</span>
            <Choice<Visibility>
              label={zh ? "谁能看到" : "Who can see it"}
              value={visibility}
              options={[
                ["public", zh ? "所有人" : "Everyone"],
                ["unlisted", zh ? "有链接的人" : "People with the link"],
                ["private", zh ? "只有我" : "Only me"],
              ]}
              disabled={busy}
              onChange={setVisibility}
            />
          </div>
          <label>
            <span>
              {zh
                ? "给哪些版本的游戏用"
                : "Which editions of the game it is for"}
            </span>
            <select
              className="xs-select"
              disabled={busy}
              value={platforms}
              onChange={(event) => setPlatforms(event.target.value)}
            >
              {WORKSHOP_UPLOAD_CHANNEL_PRESETS.map((item) => (
                <option key={item.value} value={item.value}>
                  {zh ? item.labelZh : item.labelEn}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="xs-check">
          <input
            type="checkbox"
            checked={withFile}
            disabled={busy}
            onChange={(event) => setWithFile(event.target.checked)}
          />
          <span>
            {zh
              ? "现在就把第一个版本的文件传上去"
              : "Upload the first version’s file now"}
          </span>
        </label>

        {withFile && (
          <div className="xs-acct-fields">
            <label>
              <span>
                {zh
                  ? "模组文件（.zip 或 .xspkg）"
                  : "Mod file (.zip or .xspkg)"}
              </span>
              <input
                className="xs-newmod-file"
                type="file"
                accept=".xspkg,.zip,.apmm"
                disabled={busy}
                onChange={(event) =>
                  setArchiveFile(event.target.files?.[0] ?? null)
                }
              />
              <small>
                {zh
                  ? "带 .dll 的插件会进人工代码审核；在介绍里附上源代码的地址，审得更快。"
                  : "Plugins that contain a .dll go through manual code review; linking the source in the description speeds that up."}
              </small>
            </label>
            <label>
              <span>
                {zh
                  ? "没有文件的话，填一个 https 开头的下载地址"
                  : "With no file, give a download address starting with https"}
              </span>
              <input
                className="xs-input"
                type="url"
                disabled={busy}
                value={externalUrl}
                onChange={(event) => setExternalUrl(event.target.value)}
              />
            </label>
            <div className="xs-acct-pair">
              <label>
                <span>{zh ? "版本号" : "Version"}</span>
                <input
                  className="xs-input"
                  disabled={busy}
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                />
              </label>
              <label>
                <span>
                  {zh
                    ? "标签，用逗号隔开（可以不填）"
                    : "Tags, comma-separated (optional)"}
                </span>
                <input
                  className="xs-input"
                  disabled={busy}
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                />
              </label>
            </div>
            <label>
              <span>
                {zh
                  ? "预览图（PNG、JPG 或 WebP，可以不传）"
                  : "Preview image (PNG, JPG or WebP, optional)"}
              </span>
              <input
                className="xs-newmod-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={busy}
                onChange={(event) =>
                  setPreviewFile(event.target.files?.[0] ?? null)
                }
              />
            </label>
          </div>
        )}

        {error && (
          <p className="xs-acct-notice" data-tone="error" role="alert">
            {error}
          </p>
        )}

        <div className="xs-dialog-foot">
          <button
            type="button"
            className="xs-btn xs-btn--quiet"
            disabled={busy}
            onClick={closeCreateProjectModal}
          >
            {zh ? "先不发" : "Not now"}
          </button>
          <button
            type="submit"
            className="xs-btn xs-btn--primary"
            disabled={busy}
          >
            {busy
              ? zh
                ? "正在建…"
                : "Creating…"
              : zh
                ? "建好这个模组的页面"
                : "Create this mod’s page"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** “发一个新模组”的弹窗。每次打开都是一张空表。 */
export function NewModDialog({ zh }: { zh: boolean }) {
  const { user, createProjectModalOpen } = usePlatformAccount();
  if (!createProjectModalOpen || !user) return null;
  return <Form zh={zh} />;
}
