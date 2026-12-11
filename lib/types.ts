export type AIStatus = "idle" | "thinking" | "streaming";

export type AppView = "hero" | "chat";

export type ThemeMode = "cosmic" | "aurora";

export type QualityLevel = "low" | "medium" | "high";

export type FontSizeOption = "compact" | "standard" | "large";

export type QuintechModelId =
  | "quintech-fast"
  | "quintech-pro"
  | "quintech-architect"
  | "quintech-oracle";

export interface QuintechModel {
  id: QuintechModelId;
  name: string;
  tagline: string;
  description: string;
  tier: "fast" | "pro";
  badge: string;
  accentColor: string;
  systemPrompt: string;
}

export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  /** Base64 data URL for images or decoded text excerpt for text/code files */
  dataUrl?: string;
  textContent?: string;
}

export type MessageFeedback = "up" | "down" | null;

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
  feedback?: MessageFeedback;
  modelId?: QuintechModelId;
  createdAt: string;
  isStreaming?: boolean;
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  modelId: QuintechModelId;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  theme: ThemeMode;
  quality3D: QualityLevel;
  fontSize: FontSizeOption;
  autoSpeak: boolean;
  show3DInChat: boolean;
}

export interface UserSession {
  id: string;
  email?: string;
  name?: string;
  avatarUrl?: string;
  isGuest: boolean;
}
