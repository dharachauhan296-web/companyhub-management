







import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import * as XLSX from "xlsx";
import { io } from "socket.io-client";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  PieChart,
  Pie,
  Legend,
} from "recharts";

import "./App.css";
import cartoon from "./assets/cartoon.png";

const API_URL = "http://localhost:5000/api/companies";

const formatRelativeTime = value => {
  if (!value) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

const COMPANY_PAGE_SIZE = 10;
const PAGE_SIZE = 5;

const COLORS = [
  "#a855f7", "#ec4899", "#06b6d4", "#f59e0b", "#22c55e",
  "#f97316", "#3b82f6", "#e11d48", "#14b8a6", "#8b5cf6"
];

const DEFAULT_INDUSTRIES = [
  "Information Technology", "Finance", "Education",
  "Healthcare", "Manufacturing", "Marketing",
  "Construction", "Retail", "Real Estate", "Other"
];

const DEFAULT_COLUMN_ORDER = [
  "companyName", "email", "phone", "address", "industry"
];

const COLUMN_LABELS = {
  companyName: "Company Name",
  email: "Email",
  phone: "Phone",
  address: "Address",
  industry: "Industry"
};

const EMPTY_FORM = {
  companyName: "",
  email: "",
  phone: "",
  password: "",
  address: "",
  industry: ""
};

async function apiRequest(url, options = {}) {
  const urls = [...new Set([
    url,
    url.replace("127.0.0.1", "localhost"),
    url.replace("localhost", "127.0.0.1")
  ])];

  let lastError;

  for (const target of urls) {
    try {
      const headers = { ...options.headers };

     if (
  options.body &&
  !(options.body instanceof FormData)
) {
  headers["Content-Type"] = "application/json";
}

      const response = await fetch(target, {
        ...options,
        cache: "no-store",
        headers
      });

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          result?.message ||
          result?.error ||
          `Request failed (${response.status})`
        );
      }

      return result;
    } catch (error) {
      lastError = error;
      if (error instanceof TypeError) continue;
      throw error;
    }
  }

  throw new Error(
    lastError?.message || "Backend સાથે connection થઈ શકતું નથી."
  );
}

const getCompanies = r =>
  Array.isArray(r) ? r :
  Array.isArray(r?.companies) ? r.companies :
  Array.isArray(r?.data) ? r.data :
  Array.isArray(r?.data?.companies) ? r.data.companies : null;

const getCompany = r =>
  r?.company || r?.data?.company || r?.data || r;

const normalizeIndustry = value => {
  const raw = String(value || "Other").trim();

  const aliases = {
    it: "Information Technology",
    education: "Education",
    finance: "Finance",
    marketing: "Marketing",
    other: "Other",
    "real estate": "Real Estate",
    "information technology": "Information Technology"
  };

  return aliases[raw.toLowerCase()] ||
    raw.charAt(0).toUpperCase() + raw.slice(1);
};

function Pager({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;

  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pages = Array.from(
    { length: Math.min(5, totalPages) },
    (_, i) => start + i
  );

  return (
    <div className="pagination industry-modal-pagination">
      <button disabled={page === 1} onClick={() => onChange(page - 1)}>
        Previous
      </button>

      {pages.map(n => (
        <button
          key={n}
          className={page === n ? "active" : ""}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}

      <button
        disabled={page === totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </div>
  );
}


export default function App() {
  const [companies, setCompanies] = useState([]);

  const [columnOrder, setColumnOrder] = useState(DEFAULT_COLUMN_ORDER);
  const [columnLabels, setColumnLabels] = useState({});
  const [columnMenuOpen, setColumnMenuOpen] = useState(null);

  const [renameColumn, setRenameColumn] = useState({
    open: false,
    key: "",
    name: ""
  });

  const [deleteColumn, setDeleteColumn] = useState({
    open: false,
    key: ""
  });
  const [deletedColumns, setDeletedColumns] = useState([]);
const [showRestoreColumns, setShowRestoreColumns] = useState(false);
const [restoringColumns, setRestoringColumns] = useState(false);
const [selectedRestoreColumns, setSelectedRestoreColumns] = useState([]);

  const [selectedCompany, setSelectedCompany] = useState(null);
  const [showSelectedCompanyDetails, setShowSelectedCompanyDetails] = useState(false);
  const [draggedColumn, setDraggedColumn] = useState(null);
  const [columnOrderSaving, setColumnOrderSaving] = useState(false);
  const [showChatSearch, setShowChatSearch] = useState(false);
const [chatSearchQuery, setChatSearchQuery] = useState("");
const [chatSearchFilter, setChatSearchFilter] = useState("all");
const [showStatusPage, setShowStatusPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [industrySaving, setIndustrySaving] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [currentCompany, setCurrentCompany] = useState(() => {
  try {
    const savedCompany = localStorage.getItem(
      "companyhub_current_company"
    );

    return savedCompany ? JSON.parse(savedCompany) : null;
  } catch {
    localStorage.removeItem("companyhub_current_company");
    return null;
  }
});
  const [showCompanyDetails, setShowCompanyDetails] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  const [activeMenu, setActiveMenu] = useState("dashboard");
  const [activities, setActivities] = useState([]);
  // ================= CHAT STATES =================
const [chatCompanies, setChatCompanies] = useState([]);
const [selectedChatCompany, setSelectedChatCompany] = useState(null);
const [chatMessages, setChatMessages] = useState([]);
const chatSearchResults = useMemo(() => {
  const query = chatSearchQuery.trim().toLowerCase();

  return (chatMessages || []).flatMap((msg, index) => {
    const attachments = Array.isArray(msg.attachments)
      ? msg.attachments
      : [];

    const messageText = String(msg.message || "");
    const isMessageMatch =
      (chatSearchFilter === "all" || chatSearchFilter === "messages") &&
      messageText.trim() &&
      (!query || messageText.toLowerCase().includes(query));

    const matchedAttachments = attachments.filter(attachment => {
      const isImage = String(attachment.mimeType || "").startsWith("image/");

      const allowed =
        chatSearchFilter === "all" ||
        (chatSearchFilter === "images" && isImage) ||
        (chatSearchFilter === "files" && !isImage);

      const fileName =
        `${attachment.originalName || ""} ${attachment.filename || ""}`
          .toLowerCase();

      return allowed && (!query || fileName.includes(query));
    });

    const include =
      chatSearchFilter === "images" || chatSearchFilter === "files"
        ? matchedAttachments.length > 0
        : Boolean(isMessageMatch) || matchedAttachments.length > 0;

    return include
      ? [{
          message: msg,
          index,
          matchedText: isMessageMatch ? messageText : "",
          attachments: matchedAttachments
        }]
      : [];
  });
}, [chatMessages, chatSearchQuery, chatSearchFilter]);
const [chatText, setChatText] = useState("");
const [chatCompanySearch, setChatCompanySearch] = useState("");
const [typingCompanyId, setTypingCompanyId] = useState("");
const typingTimerRef = useRef(null);
const [replyingTo, setReplyingTo] = useState(null);
const [chatPreferences, setChatPreferences] = useState({});
const [showArchivedChats, setShowArchivedChats] = useState(false);
const [companyStatuses, setCompanyStatuses] = useState([]);
const [newStatusText, setNewStatusText] = useState("");
const [showStatusComposer, setShowStatusComposer] = useState(false);
const [recordingVoice, setRecordingVoice] = useState(false);
const mediaRecorderRef = useRef(null);
const voiceSendingRef = useRef(false);
const voiceChunksRef = useRef([]);

const [attachmentDownloadProgress, setAttachmentDownloadProgress] = useState({});
// Company-wise unread message notification counts
const [chatUnreadCounts, setChatUnreadCounts] = useState({});
// Bell notifications: messages sent by this company that recipients have not read yet.
const [sentUnreadCounts, setSentUnreadCounts] = useState({});
const [notificationBellOpen, setNotificationBellOpen] = useState(false);
const [onlineCompanyIds, setOnlineCompanyIds] = useState([]);
const [chatLastMessages, setChatLastMessages] = useState({});


// ================= AUDIO / VIDEO CALL STATES =================
const [callStatus, setCallStatus] = useState("idle");
const [callType, setCallType] = useState("audio");
const [incomingCall, setIncomingCall] = useState(null);
// Persistent in-session bell entries for incoming calls.
const [callNotifications, setCallNotifications] = useState([]);
const [callDuration, setCallDuration] = useState(0);
const [isMuted, setIsMuted] = useState(false);
const [isCameraOff, setIsCameraOff] = useState(false);
const [remoteStream, setRemoteStream] = useState(null);
const [localStream, setLocalStream] = useState(null);

const peerConnectionRef = useRef(null);
const localStreamRef = useRef(null);
const remoteAudioRef = useRef(null);
const localVideoRef = useRef(null);
const remoteVideoRef = useRef(null);
const activeCallRef = useRef(null);
const callTimerRef = useRef(null);
const callStartedAtRef = useRef(null);
const callTimeoutRef = useRef(null);

const [chatsLoading, setChatsLoading] = useState(false);
const [messagesLoading, setMessagesLoading] = useState(false);
const [sendingMessage, setSendingMessage] = useState(false);
const [selectedAttachments, setSelectedAttachments] = useState([]);
const [attachmentPreviews, setAttachmentPreviews] = useState([]);
const attachmentInputRef = useRef(null);
const imageAttachmentInputRef = useRef(null);
const chatMessagesEndRef = useRef(null);
const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
const [attachmentType, setAttachmentType] = useState("file");

const filteredChatCompanies = useMemo(() => {
  const query = chatCompanySearch.trim().toLowerCase();
  return [...chatCompanies]
    .filter(company => Boolean(chatPreferences[String(company._id)]?.archived) === showArchivedChats)
    .filter(company => {
      if (!query) return true;
      const latest = chatLastMessages[String(company._id)] || {};
      return [
        company.companyName,
        company.email,
        company.industry,
        latest.senderName,
        latest.text,
        company.lastMessage?.message
      ].some(value => String(value || "").toLowerCase().includes(query));
    })
    .sort((a, b) => {
      const aPinned = Boolean(chatPreferences[String(a._id)]?.pinned);
      const bPinned = Boolean(chatPreferences[String(b._id)]?.pinned);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      const aDate = chatLastMessages[String(a._id)]?.createdAt || a.lastMessage?.createdAt || 0;
      const bDate = chatLastMessages[String(b._id)]?.createdAt || b.lastMessage?.createdAt || 0;
      return (new Date(bDate).getTime() || 0) - (new Date(aDate).getTime() || 0);
    });
}, [chatCompanies, chatCompanySearch, chatLastMessages, chatPreferences, showArchivedChats]);

// WhatsApp-style: always keep the newest message visible at the bottom.
useEffect(() => {
  if (!selectedChatCompany?._id || messagesLoading) return;
  chatMessagesEndRef.current?.scrollIntoView({
    behavior: "smooth",
    block: "end"
  });
}, [chatMessages, selectedChatCompany?._id, messagesLoading]);

useEffect(() => {
  if (!currentCompany?._id) { setChatPreferences({}); return; }
  try { setChatPreferences(JSON.parse(localStorage.getItem(`companyhub_chat_preferences_${currentCompany._id}`) || "{}")); }
  catch { setChatPreferences({}); }
}, [currentCompany?._id]);

useEffect(() => {
  if (!currentCompany?._id) return;
  apiRequest("http://localhost:5000/api/chats/status").then(items => setCompanyStatuses(Array.isArray(items) ? items : [])).catch(error => console.error("Status load failed", error));
}, [currentCompany?._id]);

const MAX_CHAT_FILES = 10;
const MAX_CHAT_FILE_SIZE = 20 * 1024 * 1024;


// Selected files માટે image preview URLs બનાવો
useEffect(() => {
  const previews = selectedAttachments.map(file => ({
    file,
    url: file.type?.startsWith("image/")
      ? URL.createObjectURL(file)
      : ""
  }));
// WhatsApp-style auto scroll to latest message

  setAttachmentPreviews(previews);

  return () => {
    previews.forEach(item => {
      if (item.url) URL.revokeObjectURL(item.url);
    });
  };
}, [selectedAttachments]);

// VIDEO / AUDIO STREAM PREVIEW
useEffect(() => {
  if (localVideoRef.current && localStream) {
    localVideoRef.current.srcObject = localStream;
  }

  if (remoteVideoRef.current && remoteStream) {
    remoteVideoRef.current.srcObject = remoteStream;
  }

  if (remoteAudioRef.current && remoteStream) {
    remoteAudioRef.current.srcObject = remoteStream;
  }
}, [localStream, remoteStream])

const handleChatAttachmentChange = e => {
  const incomingFiles = Array.from(e.target.files || []);

  const oversizedFile = incomingFiles.find(
    file => file.size > MAX_CHAT_FILE_SIZE
  );

  if (oversizedFile) {
    showMessage(
      "error",
      "File Too Large",
      `${oversizedFile.name} 20 MB કરતાં મોટી છે.`
    );
    e.target.value = "";
    return;
  }

  setSelectedAttachments(previous => {
    const combined = [...previous, ...incomingFiles];

    if (combined.length > MAX_CHAT_FILES) {
      showMessage(
        "error",
        "Attachment Limit",
        "એક messageમાં વધુમાં વધુ 10 files attach કરી શકો છો."
      );

      return combined.slice(0, MAX_CHAT_FILES);
    }

    return combined;
  });

  e.target.value = "";
};

const removeChatAttachment = index => {
  setSelectedAttachments(previous =>
    previous.filter((_, i) => i !== index)
  );
};

const getChatAttachmentUrl = attachment => {
  const url = attachment?.url || "";

  if (/^https?:\/\//i.test(url)) {
    return url;
  }

  return `http://localhost:5000${url.startsWith("/") ? url : `/${url}`}`;
};

// Download chat images/files with WhatsApp-style circular progress.
const downloadChatAttachment = async (attachment, downloadKey) => {
  if (!attachment?.url || attachmentDownloadProgress[downloadKey]?.loading) return;

  setAttachmentDownloadProgress(previous => ({
    ...previous,
    [downloadKey]: { loading: true, progress: 0, done: false }
  }));

  try {
    const response = await fetch(getChatAttachmentUrl(attachment));
    if (!response.ok) {
      throw new Error(`Download failed (${response.status})`);
    }

    const totalBytes = Number(response.headers.get("content-length")) || Number(attachment.size) || 0;
    let blob;

    if (response.body?.getReader) {
      const reader = response.body.getReader();
      const chunks = [];
      let receivedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        receivedBytes += value.length;

        const progress = totalBytes > 0
          ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100))
          : -1;

        setAttachmentDownloadProgress(previous => ({
          ...previous,
          [downloadKey]: { loading: true, progress, done: false }
        }));
      }

      blob = new Blob(chunks, { type: attachment.mimeType || "application/octet-stream" });
    } else {
      blob = await response.blob();
    }

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = attachment.originalName || "chat-attachment";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    // Keep the completed state for this attachment so its download button
    // stays hidden for the rest of this chat session.
    setAttachmentDownloadProgress(previous => ({
      ...previous,
      [downloadKey]: { loading: false, progress: 100, done: true }
    }));
  } catch (error) {
    setAttachmentDownloadProgress(previous => {
      const next = { ...previous };
      delete next[downloadKey];
      return next;
    });
    showMessage("error", "Download Failed", error.message || "File download could not be completed.");
  }
};
// ================= CHAT CLIPBOARD IMAGE PASTE =================

const handleChatPaste = (e) => {
  if (!selectedChatCompany || sendingMessage) return;

  const items = Array.from(e.clipboardData?.items || []);

  const imageFiles = items
    .filter(item => item.type?.startsWith("image/"))
    .map((item, index) => {
      const blob = item.getAsFile();

      if (!blob) return null;

      const extension = blob.type.split("/")[1] || "png";

      return new File(
        [blob],
        `pasted-image-${Date.now()}-${index}.${extension}`,
        { type: blob.type }
      );
    })
    .filter(Boolean);

  if (imageFiles.length === 0) return;

  e.preventDefault();

  const oversized = imageFiles.find(
    file => file.size > MAX_CHAT_FILE_SIZE
  );

  if (oversized) {
    showMessage(
      "error",
      "Image Too Large",
      "Image 20 MB કરતાં મોટી છે."
    );
    return;
  }

  setSelectedAttachments(previous => {
    const combined = [...previous, ...imageFiles];

    if (combined.length > MAX_CHAT_FILES) {
      showMessage(
        "error",
        "Attachment Limit",
        "એક messageમાં વધુમાં વધુ 10 files attach કરી શકો છો."
      );

      return combined.slice(0, MAX_CHAT_FILES);
    }

    return combined;
  });
};
// ================= REAL TIME CHAT SOCKET =================

const socketRef = useRef(null);
const selectedChatCompanyRef = useRef(null);

const loadSentUnreadCounts = useCallback(async () => {
  if (!currentCompany?._id) {
    setSentUnreadCounts({});
    return;
  }
  try {
    const counts = await apiRequest(
      `http://localhost:5000/api/chats/sent-unread-counts/${currentCompany._id}`
    );
    setSentUnreadCounts(
      counts && typeof counts === "object" && !Array.isArray(counts)
        ? counts
        : {}
    );
  } catch (error) {
    console.error("Sent unread notification count load failed:", error);
  }
}, [currentCompany?._id]);

// Selected company reference updated રાખો
useEffect(() => {
  selectedChatCompanyRef.current = selectedChatCompany;
}, [selectedChatCompany]);

// Save call history as a normal chat timeline item (idempotent by callId).
const saveCallLog = async ({ callId, callerCompanyId, receiverCompanyId, callType: type, callStatus: status, duration = 0 }) => {
  if (!callId || !callerCompanyId || !receiverCompanyId) return;
  try {
    const result = await apiRequest("http://localhost:5000/api/chats/call-log", {
      method: "POST",
      body: JSON.stringify({
        callId: String(callId),
        callerCompanyId: String(callerCompanyId),
        receiverCompanyId: String(receiverCompanyId),
        callType: type === "video" ? "video" : "audio",
        callStatus: status === "completed" ? "completed" : "missed",
        callDuration: Math.max(0, Number(duration) || 0)
      })
    });
    const saved = result?.chat || result?.data?.chat;
    if (saved) {
      setChatMessages(previous => previous.some(item => String(item._id) === String(saved._id))
        ? previous
        : [...previous, saved].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)));
    }
  } catch (error) {
    console.error("Call history save failed:", error);
  }
};

// Socket connection - એક login માટે એક connection
useEffect(() => {
  if (!currentCompany?._id) return;

  const socket = io("http://localhost:5000");

  socketRef.current = socket;

// Chat room join
const joinSelectedChat = () => {
  const otherCompany = selectedChatCompanyRef.current;

  // Register this company as online immediately after login,
  // even when no private conversation has been opened yet.
  socket.emit("join-chat", {
    companyId: currentCompany._id,
    ...(otherCompany?._id ? { otherCompanyId: otherCompany._id } : {})
  });

  if (otherCompany?._id) {
    console.log("Joined Private Chat:", otherCompany._id);
  }
};

// Socket connected
socket.on("connect", () => {
  console.log("Chat Socket Connected:", socket.id);
  joinSelectedChat();
  loadSentUnreadCounts();
});

// Current online companies snapshot + live presence updates
const handlePresenceSnapshot = ({ onlineCompanyIds: ids } = {}) => {
  setOnlineCompanyIds(Array.isArray(ids) ? ids.map(String) : []);
};
const handleUserPresence = ({ companyId, online } = {}) => {
  if (!companyId) return;
  setOnlineCompanyIds(previous => {
    const id = String(companyId);
    return online
      ? (previous.includes(id) ? previous : [...previous, id])
      : previous.filter(item => item !== id);
  });
};
socket.on("presence-snapshot", handlePresenceSnapshot);
socket.on("user-presence", handleUserPresence);

// Receive chat-list updates even when that private chat is not open.
const handleChatListUpdated = message => {
  if (!message) return;
  const senderId = String(message.sender?._id || message.sender || "");
  const receiverId = String(message.receiver?._id || message.receiver || "");
  const myId = String(currentCompany._id);
  if (senderId !== myId && receiverId !== myId) return;
  const otherId = senderId === myId ? receiverId : senderId;
  const otherCompany = chatCompanies.find(item => String(item._id) === otherId);
  const previewText = message.message || (message.messageType === "call"
    ? (message.callStatus === "missed" ? `📵 Missed ${message.callType || "audio"} call` : `📞 ${message.callType || "audio"} call • ${Math.floor((message.callDuration || 0) / 60)}:${String((message.callDuration || 0) % 60).padStart(2, "0")}`)
    : (message.attachments?.length ? `📎 ${message.attachments.length} attachment(s)` : "Attachment"));
  setChatLastMessages(previous => ({
    ...previous,
    [otherId]: {
      text: previewText,
      senderName: message.sender?.companyName || (senderId === myId ? (currentCompany.companyName || "You") : (otherCompany?.companyName || "Company")),
      createdAt: message.createdAt || new Date().toISOString()
    }
  }));
  setChatCompanies(previous => previous.map(company =>
    String(company._id) === otherId ? { ...company, lastMessage: message } : company
  ));
  if (String(selectedChatCompanyRef.current?._id || "") === otherId) {
    setChatMessages(previous => previous.some(item => String(item._id) === String(message._id))
      ? previous
      : [...previous, message].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)));
  }
};
socket.on("chat-list-updated", handleChatListUpdated);

// ================= INCOMING CALL =================
const handleIncomingCall = (data) => {
  if (callStatus !== "idle" || incomingCall) {
    socket.emit("call-reject", {
      toCompanyId: data.fromCompanyId,
      callId: data.callId
    });
    return;
  }

  setIncomingCall(data);
  setCallType(data.callType);
  setCallStatus("incoming");
  setCallNotifications(previous => {
    const callId = String(data.callId || `${data.fromCompanyId || "company"}-${Date.now()}`);
    if (previous.some(item => String(item.callId) === callId)) return previous;
    return [{
      callId,
      fromCompanyId: String(data.fromCompanyId || ""),
      companyName: data.fromCompanyName || data.callerName || "Company",
      callType: data.callType || "audio",
      createdAt: new Date().toISOString(),
      read: false
    }, ...previous].slice(0, 30);
  });
};

// ================= CALL ANSWERED =================
const handleCallAnswered = async ({ callId, answer }) => {
  const activeCall = activeCallRef.current;

  if (!activeCall || activeCall.callId !== callId) return;

  try {
    await peerConnectionRef.current?.setRemoteDescription(
      new RTCSessionDescription(answer)
    );

    setCallStatus("connected");
    setCallDuration(0);
    callStartedAtRef.current = Date.now();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }

    if (callTimerRef.current) clearInterval(callTimerRef.current);

    callTimerRef.current = setInterval(() => {
      setCallDuration(previous => previous + 1);
    }, 1000);
  } catch (error) {
    console.error("Call Answer Error:", error);
    endCall();
  }
};

// ================= CALL REJECTED =================
const handleCallRejected = ({ callId }) => {
  const activeCall = activeCallRef.current;
  if (activeCall?.callId !== callId) return;
  saveCallLog({
    callId,
    callerCompanyId: activeCall.callerCompanyId,
    receiverCompanyId: activeCall.receiverCompanyId,
    callType: activeCall.type,
    callStatus: "missed",
    duration: 0
  });
  alert("Your call was rejected.");
  stopCallMedia();
};

// ================= CALL ENDED =================
const handleCallEnded = ({ callId }) => {
  const activeCall = activeCallRef.current;
  if (activeCall?.callId === callId && activeCall.isCaller && callStartedAtRef.current) {
    const duration = Math.max(0, Math.floor((Date.now() - callStartedAtRef.current) / 1000));
    saveCallLog({
      callId,
      callerCompanyId: activeCall.callerCompanyId,
      receiverCompanyId: activeCall.receiverCompanyId,
      callType: activeCall.type,
      callStatus: "completed",
      duration
    });
  }
  if (activeCall?.callId !== callId && incomingCall?.callId !== callId) return;
  stopCallMedia();
};

// ================= ICE CANDIDATE =================
const handleCallIceCandidate = async ({ callId, candidate }) => {
  if (activeCallRef.current?.callId !== callId) return;

  try {
    await peerConnectionRef.current?.addIceCandidate(
      new RTCIceCandidate(candidate)
    );
  } catch (error) {
    console.error("ICE Candidate Error:", error);
  }
};

socket.on("incoming-call", handleIncomingCall);
socket.on("call-answered", handleCallAnswered);
socket.on("call-rejected", handleCallRejected);
socket.on("call-ended", handleCallEnded);
socket.on("call-ice-candidate", handleCallIceCandidate);
socket.on("call-failed", ({ callId } = {}) => {
  const activeCall = activeCallRef.current;
  if (!activeCall || activeCall.callId !== callId) return;
  saveCallLog({
    callId,
    callerCompanyId: activeCall.callerCompanyId,
    receiverCompanyId: activeCall.receiverCompanyId,
    callType: activeCall.type,
    callStatus: "missed",
    duration: 0
  });
  stopCallMedia();
});


// Delivered / Seen status update
socket.on("message-status-updated", ({ messageId, delivered, read }) => {
  if (read === true) loadSentUnreadCounts();
  setChatMessages(prev =>
    prev.map(msg =>
      String(msg._id) === String(messageId)
        ? {
            ...msg,
            delivered: delivered === true ? true : msg.delivered,
            read: read === true ? true : msg.read
          }
        : msg
    )
  );
});

// Messages marked as Seen
socket.on("messages-read", ({ messageIds }) => {
  if (!Array.isArray(messageIds)) return;

  loadSentUnreadCounts();
  const readIds = messageIds.map(id => String(id));

  setChatMessages(prev =>
    prev.map(msg =>
      readIds.includes(String(msg._id))
        ? {
            ...msg,
            read: true,
            readAt: new Date()
          }
        : msg
    )
  );
});

// Receive message instantly
const handleReceiveMessage = (incomingMessage) => {
  if (!incomingMessage) return;

  const senderId =
    incomingMessage.sender?._id || incomingMessage.sender;

  const receiverId =
    incomingMessage.receiver?._id || incomingMessage.receiver;

  const myId = String(currentCompany._id);
  const selectedId = selectedChatCompanyRef.current?._id;

  if (!selectedId) return;

  const otherId = String(selectedId);

  const isCurrentChat =
    (String(senderId) === myId &&
      String(receiverId) === otherId) ||
    (String(senderId) === otherId &&
      String(receiverId) === myId);

  if (!isCurrentChat) return;

  setChatMessages(prev => {
    const alreadyExists = prev.some(
      msg => String(msg._id) === String(incomingMessage._id)
    );

    if (alreadyExists) return prev;

    return [...prev, incomingMessage];
  });
};


// Receive message and confirm delivery + read
const handleSocketReceiveMessage = (receivedMessage) => {
  if (!receivedMessage) return;

  const previewSenderId = receivedMessage.sender?._id || receivedMessage.sender;
  const previewReceiverId = receivedMessage.receiver?._id || receivedMessage.receiver;
  const previewOtherId = String(previewSenderId) === String(currentCompany._id)
    ? String(previewReceiverId)
    : String(previewSenderId);
  const previewCompany = chatCompanies.find(item => String(item._id) === previewOtherId);
  // Update the conversation preview for BOTH sender and receiver.
  // The sidebar is sorted by this timestamp, so the newest conversation
  // moves to the top automatically without the user clicking it.
  const messageTime = receivedMessage.createdAt || new Date().toISOString();
  if (previewCompany) {
    setChatCompanies(previous => {
      const exists = previous.some(item => String(item._id) === previewOtherId);
      if (!exists) return previous;
      return previous.map(item =>
        String(item._id) === previewOtherId
          ? { ...item, lastMessage: receivedMessage }
          : item
      );
    });
  }
  setChatLastMessages(previous => ({
    ...previous,
    [previewOtherId]: {
      text: receivedMessage.message || (receivedMessage.attachments?.length ? `📎 ${receivedMessage.attachments.length} attachment(s)` : "Attachment"),
      senderName: receivedMessage.sender?.companyName || (String(previewSenderId) === String(currentCompany._id) ? (currentCompany.companyName || "You") : (previewCompany?.companyName || "Company")),
      createdAt: messageTime
    }
  }));

  handleReceiveMessage(receivedMessage);

  const senderId =
    receivedMessage.sender?._id ||
    receivedMessage.sender;

  const receiverId =
    receivedMessage.receiver?._id ||
    receivedMessage.receiver;

  const myId = String(currentCompany._id);

  const selectedId = String(
    selectedChatCompanyRef.current?._id || ""
  );

  // Incoming messages increase the sender company's unread count,
  // except when that sender's chat is already open.
  if (
    String(receiverId) === myId &&
    String(senderId) !== myId &&
    receivedMessage._id
  ) {
    if (String(senderId) === selectedId && selectedId) {
      // The open chat is already being viewed; the existing read ACK below handles it.
      setChatUnreadCounts(previous => ({ ...previous, [String(senderId)]: 0 }));
    } else {
      setChatUnreadCounts(previous => ({
        ...previous,
        [String(senderId)]: (Number(previous[String(senderId)]) || 0) + 1
      }));
    }
  }

  // Confirm message delivered
  if (
    String(receiverId) === myId &&
    receivedMessage._id
  ) {
    socket.emit("message-delivered", {
      messageId: receivedMessage._id,
      companyId: currentCompany._id
    });

    console.log(
      "Message Delivery Confirmed:",
      receivedMessage._id
    );
  }

  // Confirm message read when chat is open
  if (
    String(receiverId) === myId &&
    String(senderId) === selectedId &&
    selectedId &&
    receivedMessage._id
  ) {
    socket.emit("message-read", {
      messageId: receivedMessage._id
    });

    console.log(
      "Message Read Confirmed:",
      receivedMessage._id
    );
  }
};


socket.on("receive-message", handleSocketReceiveMessage);
const handleUserTyping = ({ companyId, typing } = {}) => {
  if (String(companyId) !== String(selectedChatCompanyRef.current?._id || "")) return;
  setTypingCompanyId(typing ? String(companyId) : "");
};
const handleMessageUpdated = updated => {
  if (!updated?._id) return;
  setChatMessages(prev => prev.map(item => String(item._id) === String(updated._id) ? updated : item));
};
socket.on("user-typing", handleUserTyping);
socket.on("message-updated", handleMessageUpdated);
socket.on("company-status-updated", status => setCompanyStatuses(prev => [status, ...prev.filter(item => String(item._id) !== String(status._id))]));

  // Cleanup on logout / company change
  return () => {
    socket.off("receive-message", handleSocketReceiveMessage);
socket.off("user-typing", handleUserTyping);
socket.off("message-updated", handleMessageUpdated);
socket.off("company-status-updated");
socket.off("presence-snapshot", handlePresenceSnapshot);
socket.off("user-presence", handleUserPresence);
socket.off("chat-list-updated", handleChatListUpdated);

socket.off("incoming-call", handleIncomingCall);
socket.off("call-answered", handleCallAnswered);
socket.off("call-rejected", handleCallRejected);
socket.off("call-ended", handleCallEnded);
socket.off("call-ice-candidate", handleCallIceCandidate);
socket.off("call-failed");

    socket.disconnect();

    if (socketRef.current === socket) {
      socketRef.current = null;
    }
  };
}, [
  currentCompany?._id,
  currentCompany?.columnOrder,
  currentCompany?.columnLabels,
  currentCompany?.deletedColumns,
  loadSentUnreadCounts
]);
// Selected company બદલાય ત્યારે private room join કરો
useEffect(() => {
  if (!currentCompany?._id || !selectedChatCompany?._id) {
    return;
  }

  if (!socketRef.current) return;

  socketRef.current.emit("join-chat", {
    companyId: currentCompany._id,
    otherCompanyId: selectedChatCompany._id
  });

  console.log(
    "Private Room Joined:",
    selectedChatCompany._id
  );
}, [currentCompany?._id, selectedChatCompany?._id]);
  const [popup, setPopup] = useState({
    show: false,
    type: "success",
    title: "",
    message: ""
  });

  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);

  const [search, setSearch] = useState("");
  const [companyPage, setCompanyPage] = useState(1);

  const [sortConfig, setSortConfig] = useState({
    key: "companyName",
    direction: "asc"
  });

  const [customIndustries, setCustomIndustries] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("companyhub_custom_industries") || "[]");
    } catch {
      return [];
    }
  });

  const [deletedIndustries, setDeletedIndustries] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("companyhub_deleted_industries") || "[]");
    } catch {
      return [];
    }
  });

  const [industryFilter, setIndustryFilter] = useState("");
  const [industryCardSearch, setIndustryCardSearch] = useState("");
  const [industryPage, setIndustryPage] = useState(1);

  const [industryEditor, setIndustryEditor] = useState({
    open: false,
    mode: "add",
    oldName: "",
    name: ""
  });

  const [industryModal, setIndustryModal] = useState(false);
  const [selectedIndustry, setSelectedIndustry] = useState("");
  const [industrySearch, setIndustrySearch] = useState("");
  const [detailPage, setDetailPage] = useState(1);

  const [industrySort, setIndustrySort] = useState({
    key: "companyName",
    direction: "asc"
  });

  const showMessage = (type, title, message) =>
    setPopup({ show: true, type, title, message });

  const getColumnLabel = key =>
    columnLabels?.[key] || COLUMN_LABELS[key] || key;

  const addActivity = (action, companyName) =>
    setActivities(prev => [
      {
        id: `${Date.now()}-${Math.random()}`,
        action,
        companyName,
        date: new Date().toLocaleString()
      },
      ...prev
    ]);
   
// RESTORE DELETED COLUMNS
const restoreSelectedColumns = async () => {
  if (
    !currentCompany?._id ||
    selectedRestoreColumns.length === 0 ||
    restoringColumns
  ) {
    return;
  }

  try {
    setRestoringColumns(true);

    const response = await apiRequest(
      `${API_URL}/${currentCompany._id}/columns/restore`,
      {
        method: "PUT",
        body: JSON.stringify({
          columnKeys: selectedRestoreColumns
        })
      }
    );

    const updatedOrder = response.columnOrder || [
      ...columnOrder,
      ...selectedRestoreColumns.filter(
        col => !columnOrder.includes(col)
      )
    ];

    const updatedDeletedColumns = response.deletedColumns ||
      deletedColumns.filter(
        col => !selectedRestoreColumns.includes(col)
      );

    const updatedLabels = {
      ...columnLabels,
      ...(response.columnLabels || {})
    };

    setColumnOrder(updatedOrder);
    setDeletedColumns(updatedDeletedColumns);
    setColumnLabels(updatedLabels);

    setCurrentCompany(prev => ({
      ...prev,
      columnOrder: updatedOrder,
      deletedColumns: updatedDeletedColumns,
      columnLabels: updatedLabels
    }));

    setSelectedRestoreColumns([]);
    setShowRestoreColumns(false);

    showMessage(
      "success",
      "Columns Restored",
      "Selected columns successfully restored."
    );

  } catch (error) {
    showMessage(
      "error",
      "Restore Failed",
      error.message
    );
  } finally {
    setRestoringColumns(false);
  }
};

  // COMPANY LOGIN
  const handleCompanyLogin = async e => {
    e.preventDefault();
    if (loginLoading) return;

    try {
      setLoginLoading(true);
      setLoginError("");

      const response = await apiRequest(`${API_URL}/login`, {
        method: "POST",
        body: JSON.stringify({
          email: loginEmail.trim().toLowerCase(),
          password: loginPassword
        })
      });

      const company = getCompany(response);

      if (!company?._id) {
        throw new Error("Invalid login response.");
      }

      // Deleted columns must NOT be added back automatically.
      const savedOrder = Array.isArray(company.columnOrder)
        ? company.columnOrder
        : DEFAULT_COLUMN_ORDER;

      const validOrder = savedOrder.filter(col =>
        DEFAULT_COLUMN_ORDER.includes(col)
      );

      const savedLabels = company.columnLabels || {};

      setColumnOrder(validOrder);
      setColumnLabels(savedLabels);
      setDeletedColumns(company.deletedColumns || []);
setSelectedRestoreColumns([]);
setShowRestoreColumns(false);
      setColumnMenuOpen(null);
      setCurrentCompany(company);

// Browserમાં Login માહિતી સાચવો
const { password, ...safeCompanyData } = company;

localStorage.setItem(
  "companyhub_current_company",
  JSON.stringify(safeCompanyData)
);
      localStorage.setItem(
  "companyhub_current_company",
  JSON.stringify(company)
);
      setLoginEmail("");
      setLoginPassword("");
      setLoginError("");
      setActiveMenu("dashboard");

    } catch (error) {
      setLoginError(error.message || "Invalid Email or Password.");
    } finally {
      setLoginLoading(false);
    }
  };

  // COMPANY LOGOUT
  const handleCompanyLogout = () => {
    localStorage.removeItem("companyhub_current_company");
    setCurrentCompany(null);
    setLoginEmail("");
    setLoginPassword("");
    setLoginError("");
    setSelectedAttachments([]);
setChatMessages([]);
setChatUnreadCounts({});
setSentUnreadCounts({});
setNotificationBellOpen(false);
setSelectedChatCompany(null);

    setColumnOrder(DEFAULT_COLUMN_ORDER);
    setColumnLabels({});
    setColumnMenuOpen(null);
    setRenameColumn({ open: false, key: "", name: "" });
    setDeleteColumn({ open: false, key: "" });
    setDraggedColumn(null);

    setActiveMenu("dashboard");
    setShowForm(false);
    setIndustryModal(false);

    setIndustryEditor(p => ({ ...p, open: false }));
  };

  // LOAD COMPANIES
  const loadCompanies = useCallback(async () => {
    try {
      setLoading(true);

      const data = getCompanies(await apiRequest(API_URL));

console.log("API DATA:", data);
console.log("TOTAL COMPANIES:", data?.length);

if (!data) {
  throw new Error("API માંથી યોગ્ય company array મળ્યો નથી.");
}

setCompanies(data);
    } catch (e) {
      console.error(e);
      showMessage("error", "Data Loading Error", e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
  if (!currentCompany?._id) return;

  const savedOrder = Array.isArray(currentCompany.columnOrder)
    ? currentCompany.columnOrder
    : DEFAULT_COLUMN_ORDER;

  const validOrder = savedOrder.filter(col =>
    DEFAULT_COLUMN_ORDER.includes(col)
  );

  setColumnOrder(validOrder);
  setColumnLabels(currentCompany.columnLabels || {});
  setDeletedColumns(currentCompany.deletedColumns || []);
}, [currentCompany?._id]);

  useEffect(() => {
    localStorage.setItem(
      "companyhub_custom_industries",
      JSON.stringify(customIndustries)
    );
  }, [customIndustries]);

  useEffect(() => {
    localStorage.setItem(
      "companyhub_deleted_industries",
      JSON.stringify(deletedIndustries)
    );
  }, [deletedIndustries]);

  // INDUSTRY ENTRIES
  const industryEntries = useMemo(() => {
    const counts = {};

    companies.forEach(c => {
      const n = normalizeIndustry(c.industry);
      counts[n] = (counts[n] || 0) + 1;
    });

    [...DEFAULT_INDUSTRIES, ...customIndustries].forEach(n => {
      if (!(n in counts)) counts[n] = 0;
    });

    deletedIndustries.forEach(n => {
      if ((counts[n] || 0) === 0) delete counts[n];
    });

    return Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0]));
  }, [companies, customIndustries, deletedIndustries]);

  // INDUSTRY OPTIONS
  const industryOptions = useMemo(
    () =>
      [...new Set([
        ...DEFAULT_INDUSTRIES,
        ...customIndustries,
        ...companies.map(c => normalizeIndustry(c.industry))
      ])]
        .filter(n =>
          !deletedIndustries.includes(n) ||
          companies.some(c => normalizeIndustry(c.industry) === n)
        )
        .sort(),
    [companies, customIndustries, deletedIndustries]
  );

  const totalCompanies = companies.length;

  const barChartData = industryEntries
    .filter(([, count]) => count > 0)
    .map(([industry, count], i) => ({
      industry,
      count,
      color: COLORS[i % COLORS.length]
    }));

  const getPercentage = count =>
    totalCompanies ? Math.round(count / totalCompanies * 100) : 0;

  // FILTER COMPANIES
  const filteredCompanies = useMemo(
    () =>
      companies.filter(c =>
        [c.companyName, c.email, c.phone, c.address, c.industry]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase())
      ),
    [companies, search]
  );

  // SORT COMPANIES
  const sortedCompanies = useMemo(
    () =>
      [...filteredCompanies].sort(
        (a, b) =>
          String(a[sortConfig.key] || "").localeCompare(
            String(b[sortConfig.key] || ""),
            undefined,
            { sensitivity: "base" }
          ) * (sortConfig.direction === "asc" ? 1 : -1)
      ),
    [filteredCompanies, sortConfig]
  );

  const companyTotalPages = Math.ceil(sortedCompanies.length / COMPANY_PAGE_SIZE);

  const pageCompanies = sortedCompanies.slice(
    (companyPage - 1) * COMPANY_PAGE_SIZE,
    companyPage * COMPANY_PAGE_SIZE
  );

  useEffect(() => {
    if (companyPage > Math.max(1, companyTotalPages)) {
      setCompanyPage(Math.max(1, companyTotalPages));
    }
  }, [companyPage, companyTotalPages]);

  // ================= SEND CHAT MESSAGE WITH ATTACHMENTS =================

const createPeerConnection = (targetCompanyId, callId) => {
  const peer = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  });

  peerConnectionRef.current = peer;

  peer.onicecandidate = (event) => {
    if (event.candidate) {
      socketRef.current?.emit("call-ice-candidate", {
        toCompanyId: targetCompanyId,
        callId,
        candidate: event.candidate
      });
    }
  };

  peer.ontrack = (event) => {
    const stream = event.streams[0];
    setRemoteStream(stream);

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
    }

    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
    }
  };

  return peer;
};

const stopCallMedia = () => {
  if (callTimeoutRef.current) {
    clearTimeout(callTimeoutRef.current);
    callTimeoutRef.current = null;
  }
  callStartedAtRef.current = null;
  if (callTimerRef.current) {
    clearInterval(callTimerRef.current);
    callTimerRef.current = null;
  }

  localStreamRef.current?.getTracks().forEach(track => track.stop());

  if (peerConnectionRef.current) {
    peerConnectionRef.current.close();
    peerConnectionRef.current = null;
  }

  localStreamRef.current = null;
  activeCallRef.current = null;

  setLocalStream(null);
  setRemoteStream(null);
  setCallDuration(0);
  setIsMuted(false);
  setIsCameraOff(false);
  setCallStatus("idle");
  setIncomingCall(null);
};

const startCall = async (type) => {
  try {
    if (!selectedChatCompany?._id || callStatus !== "idle") return;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === "video"
    });

    localStreamRef.current = stream;
    setLocalStream(stream);

    const callId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const targetCompanyId = String(selectedChatCompany._id);

    activeCallRef.current = {
      callId,
      targetCompanyId,
      callerCompanyId: String(currentCompany._id),
      receiverCompanyId: targetCompanyId,
      type,
      isCaller: true
    };

    const peer = createPeerConnection(targetCompanyId, callId);

    stream.getTracks().forEach(track => peer.addTrack(track, stream));

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);

    socketRef.current?.emit("call-user", {
      toCompanyId: targetCompanyId,
      callId,
      callType: type,
      offer,
      callerName: currentCompany.companyName || "Company"
    });

    setCallType(type);
    setCallStatus("calling");
    if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
    callTimeoutRef.current = setTimeout(() => {
      const stillCalling = activeCallRef.current?.callId === callId;
      if (!stillCalling || callStartedAtRef.current) return;
      saveCallLog({
        callId,
        callerCompanyId: String(currentCompany._id),
        receiverCompanyId: targetCompanyId,
        callType: type,
        callStatus: "missed",
        duration: 0
      });
      socketRef.current?.emit("call-end", { toCompanyId: targetCompanyId, callId });
      stopCallMedia();
    }, 30000);
  } catch (error) {
    console.error("Start Call Error:", error);
    alert("Unable to start call. Please allow microphone/camera permission.");
    stopCallMedia();
  }
};

// ================= ACCEPT INCOMING CALL =================
const acceptIncomingCall = async () => {
  try {
    if (!incomingCall) return;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: incomingCall.callType === "video"
    });

    localStreamRef.current = stream;
    setLocalStream(stream);

    const targetCompanyId = String(incomingCall.fromCompanyId);
    const callId = incomingCall.callId;

    activeCallRef.current = {
      callId,
      targetCompanyId,
      callerCompanyId: String(incomingCall.fromCompanyId),
      receiverCompanyId: String(currentCompany._id),
      type: incomingCall.callType,
      isCaller: false
    };

    const peer = createPeerConnection(targetCompanyId, callId);

    stream.getTracks().forEach(track => {
      peer.addTrack(track, stream);
    });

    await peer.setRemoteDescription(
      new RTCSessionDescription(incomingCall.offer)
    );

    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);

    socketRef.current?.emit("call-answer", {
      toCompanyId: targetCompanyId,
      callId,
      answer
    });

    setCallType(incomingCall.callType);
    setCallStatus("connected");
    setIncomingCall(null);
    callStartedAtRef.current = Date.now();
    setCallDuration(0);
    if (callTimerRef.current) clearInterval(callTimerRef.current);
    callTimerRef.current = setInterval(() => {
      setCallDuration(previous => previous + 1);
    }, 1000);

  } catch (error) {
    console.error("Accept Call Error:", error);
    alert("Unable to accept call. Please check microphone/camera permission.");
    stopCallMedia();
  }
};

// ================= REJECT INCOMING CALL =================
const rejectIncomingCall = () => {
  if (!incomingCall) return;

  // Save from the receiver side too. The callId unique index on the
  // backend makes this safe if the caller also receives call-rejected.
  saveCallLog({
    callId: incomingCall.callId,
    callerCompanyId: String(incomingCall.fromCompanyId),
    receiverCompanyId: String(currentCompany._id),
    callType: incomingCall.callType || "audio",
    callStatus: "missed",
    duration: 0
  });

  socketRef.current?.emit("call-reject", {
    toCompanyId: incomingCall.fromCompanyId,
    callId: incomingCall.callId
  });
  setIncomingCall(null);
  setCallStatus("idle");
};

// ================= END CALL =================
const endCall = () => {
  const activeCall = activeCallRef.current;

  if (activeCall) {
    socketRef.current?.emit("call-end", {
      toCompanyId: activeCall.targetCompanyId,
      callId: activeCall.callId
    });
    if (callStartedAtRef.current) {
      // Either participant can end the call. Save from the local side;
      // the backend deduplicates the caller/receiver requests by callId.
      saveCallLog({
        callId: activeCall.callId,
        callerCompanyId: activeCall.callerCompanyId,
        receiverCompanyId: activeCall.receiverCompanyId,
        callType: activeCall.type,
        callStatus: "completed",
        duration: Math.max(0, Math.floor((Date.now() - callStartedAtRef.current) / 1000))
      });
    } else if (activeCall.isCaller) {
      saveCallLog({
        callId: activeCall.callId,
        callerCompanyId: activeCall.callerCompanyId,
        receiverCompanyId: activeCall.receiverCompanyId,
        callType: activeCall.type,
        callStatus: "missed",
        duration: 0
      });
    }
  }

  stopCallMedia();
};

// ================= MUTE MICROPHONE =================
const toggleMute = () => {
  const audioTracks = localStreamRef.current?.getAudioTracks() || [];

  audioTracks.forEach(track => {
    track.enabled = isMuted;
  });

  setIsMuted(!isMuted);
};

// ================= CAMERA ON / OFF =================
const toggleCamera = () => {
  const videoTracks = localStreamRef.current?.getVideoTracks() || [];

  videoTracks.forEach(track => {
    track.enabled = isCameraOff;
  });

  setIsCameraOff(!isCameraOff);
};



const updateChatPreference = (companyId, patch) => {
  setChatPreferences(previous => {
    const next = { ...previous, [String(companyId)]: { ...(previous[String(companyId)] || {}), ...patch } };
    try { localStorage.setItem(`companyhub_chat_preferences_${currentCompany?._id || "guest"}`, JSON.stringify(next)); } catch (error) { console.error(error); }
    return next;
  });
};

const handleChatTyping = value => {
  setChatText(value);
  if (!selectedChatCompany?._id || !currentCompany?._id || !socketRef.current) return;
  socketRef.current.emit("typing-start", { companyId: currentCompany._id, otherCompanyId: selectedChatCompany._id });
  if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
  typingTimerRef.current = setTimeout(() => {
    socketRef.current?.emit("typing-stop", { companyId: currentCompany._id, otherCompanyId: selectedChatCompany._id });
  }, 1100);
};

const reactToMessage = async (messageId, emoji) => {
  try {
    const result = await apiRequest(`http://localhost:5000/api/chats/${messageId}/reaction`, { method: "POST", body: JSON.stringify({ companyId: currentCompany._id, emoji }) });
    const updated = result?.chat;
    if (updated) setChatMessages(prev => prev.map(item => String(item._id) === String(messageId) ? updated : item));
  } catch (error) { showMessage("error", "Reaction Failed", error.message); }
};

const deleteMessageForEveryone = async messageId => {
  if (!window.confirm("Delete this message for everyone?")) return;
  try {
    const result = await apiRequest(`http://localhost:5000/api/chats/${messageId}`, { method: "DELETE", body: JSON.stringify({ companyId: currentCompany._id }) });
    if (result?.chat) setChatMessages(prev => prev.map(item => String(item._id) === String(messageId) ? result.chat : item));
  } catch (error) { showMessage("error", "Delete Failed", error.message); }
};

const startVoiceRecording = async () => {
  if (
    voiceSendingRef.current ||
    mediaRecorderRef.current?.state === "recording"
  ) return;

  try {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new Error("Voice recording is not supported in this browser.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);

    mediaRecorderRef.current = recorder;
    voiceChunksRef.current = [];
    voiceSendingRef.current = false;

    recorder.ondataavailable = event => {
      if (event.data?.size) {
        voiceChunksRef.current.push(event.data);
      }
    };

    recorder.onstop = async () => {
      if (voiceSendingRef.current) return;

      voiceSendingRef.current = true;
      stream.getTracks().forEach(track => track.stop());

      try {
        const blob = new Blob(voiceChunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });

        if (blob.size) {
          const file = new File(
            [blob],
            `voice-${Date.now()}.webm`,
            { type: blob.type }
          );

          const data = new FormData();
          data.append("sender", currentCompany._id);
          data.append("receiver", selectedChatCompany._id);
          data.append("message", "");
          data.append("attachments", file);

          const result = await apiRequest(
            "http://localhost:5000/api/chats/send",
            { method: "POST", body: data }
          );

          if (result?.chat) {
            setChatMessages(prev => {
              if (prev.some(item => String(item._id) === String(result.chat._id))) {
                return prev;
              }
              return [...prev, result.chat];
            });
          }
        }
      } catch (error) {
        showMessage("error", "Voice Message Failed", error.message);
      } finally {
        voiceSendingRef.current = false;
        setRecordingVoice(false);
        mediaRecorderRef.current = null;
        voiceChunksRef.current = [];
      }
    };

    recorder.start();
    setRecordingVoice(true);
  } catch (error) {
    voiceSendingRef.current = false;
    setRecordingVoice(false);
    showMessage("error", "Microphone Error", error.message);
  }
};

const stopVoiceRecording = () => {
  const recorder = mediaRecorderRef.current;

  if (recorder && recorder.state === "recording") {
    recorder.stop();
  }
};

const publishCompanyStatus = async () => {
  if (!currentCompany?._id || !newStatusText.trim()) return;
  try { await apiRequest("http://localhost:5000/api/chats/status", { method: "POST", body: JSON.stringify({ companyId: currentCompany._id, text: newStatusText.trim() }) }); setNewStatusText(""); setShowStatusComposer(false); const items = await apiRequest("http://localhost:5000/api/chats/status"); setCompanyStatuses(Array.isArray(items) ? items : []); }
  catch (error) { showMessage("error", "Status Failed", error.message); }
};

const sendChatMessage = async e => {
  e.preventDefault();

  const message = chatText.trim();

  if (
    (!message && selectedAttachments.length === 0) ||
    !currentCompany?._id ||
    !selectedChatCompany?._id ||
    sendingMessage
  ) {
    return;
  }

  try {
    setSendingMessage(true);

    const formData = new FormData();

    formData.append("sender", currentCompany._id);
    formData.append("receiver", selectedChatCompany._id);
    formData.append("message", message);
    if (replyingTo?._id) formData.append("replyTo", replyingTo._id);

    selectedAttachments.forEach(file => {
      formData.append("attachments", file);
    });

    const response = await apiRequest(
      "http://localhost:5000/api/chats/send",
      {
        method: "POST",
        body: formData
      }
    );

    const savedMessage =
      response?.chat ||
      response?.data?.chat ||
      null;

    if (savedMessage?._id) {
      setChatMessages(previous => {
        const exists = previous.some(
          msg => String(msg._id) === String(savedMessage._id)
        );

        if (exists) return previous;

       return [...previous, savedMessage];
      });
    } else {
      await loadChatMessages(selectedChatCompany);
    }

    setChatText("");
    socketRef.current?.emit("typing-stop", { companyId: currentCompany._id, otherCompanyId: selectedChatCompany._id });
    setReplyingTo(null);
    setSelectedAttachments([]);
    await loadSentUnreadCounts();

    if (attachmentInputRef.current) {
      attachmentInputRef.current.value = "";
    }

  } catch (error) {
    showMessage(
      "error",
      "Message Send Failed",
      error.message
    );
  } finally {
    setSendingMessage(false);
  }
};
  // ================= COLUMN DRAG START =================
  const handleColumnDragStart = (e, key) => {
    setDraggedColumn(key);

    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", key);
  };

  // ================= COLUMN DRAG DROP =================
  const handleColumnDrop = async (e, targetKey) => {
    e.preventDefault();

    const sourceKey =
      draggedColumn || e.dataTransfer.getData("text/plain");

    if (!sourceKey || sourceKey === targetKey) {
      setDraggedColumn(null);
      return;
    }

    const oldOrder = [...columnOrder];

    const sourceIndex = oldOrder.indexOf(sourceKey);
    const targetIndex = oldOrder.indexOf(targetKey);

    if (sourceIndex === -1 || targetIndex === -1) {
      setDraggedColumn(null);
      return;
    }

    const newOrder = [...oldOrder];

    newOrder.splice(sourceIndex, 1);
    newOrder.splice(targetIndex, 0, sourceKey);

    setColumnOrder(newOrder);
    setDraggedColumn(null);

    try {
      setColumnOrderSaving(true);

      await apiRequest(
        `${API_URL}/${currentCompany._id}/column-order`,
        {
          method: "PUT",
          body: JSON.stringify({
            columnOrder: newOrder
          })
        }
      );

      setCurrentCompany(prev => ({
        ...prev,
        columnOrder: newOrder
      }));

    } catch (error) {
      setColumnOrder(oldOrder);

      showMessage(
        "error",
        "Column Order Save Failed",
        error.message
      );

    } finally {
      setColumnOrderSaving(false);
    }
  };


  // FILTER INDUSTRIES
  const filteredIndustries = useMemo(
    () =>
      industryEntries.filter(([name]) =>
        name.toLowerCase().includes(industryCardSearch.trim().toLowerCase()) &&
        (!industryFilter || name === industryFilter)
      ),
    [industryEntries, industryCardSearch, industryFilter]
  );

  const industryTotalPages = Math.ceil(filteredIndustries.length / PAGE_SIZE);

  const pageIndustries = filteredIndustries.slice(
    (industryPage - 1) * PAGE_SIZE,
    industryPage * PAGE_SIZE
  );

  useEffect(() => {
    setIndustryPage(1);
  }, [industryCardSearch, industryFilter]);

  useEffect(() => {
    if (industryPage > Math.max(1, industryTotalPages)) {
      setIndustryPage(Math.max(1, industryTotalPages));
    }
  }, [industryPage, industryTotalPages]);

  // SELECTED INDUSTRY COMPANIES
  const selectedCompanies = useMemo(
    () =>
      companies
        .filter(c => normalizeIndustry(c.industry) === selectedIndustry)
        .filter(c =>
          [c.companyName, c.email, c.phone, c.address]
            .join(" ")
            .toLowerCase()
            .includes(industrySearch.toLowerCase())
        )
        .sort(
          (a, b) =>
            String(a[industrySort.key] || "").localeCompare(
              String(b[industrySort.key] || ""),
              undefined,
              { sensitivity: "base" }
            ) * (industrySort.direction === "asc" ? 1 : -1)
        ),
    [companies, selectedIndustry, industrySearch, industrySort]
  );

  const detailTotalPages = Math.ceil(selectedCompanies.length / PAGE_SIZE);

  const detailCompanies = selectedCompanies.slice(
    (detailPage - 1) * PAGE_SIZE,
    detailPage * PAGE_SIZE
  );

  useEffect(() => {
    if (detailPage > Math.max(1, detailTotalPages)) {
      setDetailPage(Math.max(1, detailTotalPages));
    }
  }, [detailPage, detailTotalPages]);

  // OPEN ADD COMPANY
  const openAddCompany = () => {
    setEditId(null);
    setFormData(EMPTY_FORM);
    setShowForm(true);
  };

  // EDIT COMPANY
  const editCompany = async c => {
    try {
      const response = await apiRequest(`${API_URL}/${c._id}`);
      const company = getCompany(response);

      setEditId(company._id);
      setFormData({
        companyName: company.companyName || "",
        email: company.email || "",
        phone: String(company.phone || ""),
        password: company.password || "",
        address: company.address || "",
        industry: normalizeIndustry(company.industry)
      });

      setShowForm(true);
    } catch (error) {
      alert(error.message);
    }
  };

  // FORM CHANGE
  const handleChange = e => {
    const { name, value } = e.target;

    if (name === "phone" && (!/^\d*$/.test(value) || value.length > 10)) {
      return;
    }

    setFormData(p => ({ ...p, [name]: value }));
  };

  // SUBMIT COMPANY
  const submitCompany = async e => {
    e.preventDefault();
    if (saving) return;

    const email = formData.email.trim().toLowerCase();
    const phone = formData.phone.trim();

    if (!/^\d{10}$/.test(phone)) {
      return showMessage(
        "error",
        "Invalid Phone Number",
        "Phone number માં 10 digits હોવા જોઈએ."
      );
    }

    if (companies.some(c =>
      c.email?.toLowerCase() === email && c._id !== editId
    )) {
      return showMessage(
        "error",
        "Email Already Exists",
        "આ email બીજી કંપની માટે વપરાયેલો છે."
      );
    }

    const data = {
      companyName: formData.companyName.trim(),
      email,
      phone,
      password: formData.password.trim(),
      address: formData.address.trim(),
      industry: formData.industry.trim()
    };

    try {
      setSaving(true);

      if (editId) {
        const updated = getCompany(
          await apiRequest(`${API_URL}/${editId}`, {
            method: "PUT",
            body: JSON.stringify(data)
          })
        );

        if (!updated?._id) {
          throw new Error("Updated company response મળ્યો નથી.");
        }

        setCompanies(p => p.map(c => c._id === editId ? updated : c));
        addActivity("Updated", updated.companyName);

        showMessage("success", "Company Updated", "કંપની સફળતાપૂર્વક update થઈ.");
      } else {
        const added = getCompany(
          await apiRequest(API_URL, {
            method: "POST",
            body: JSON.stringify(data)
          })
        );

        if (!added?._id) {
          throw new Error("New company response મળ્યો નથી.");
        }

        setCompanies(p => [added, ...p]);
        setCompanyPage(1);
        addActivity("Added", added.companyName);

        showMessage("success", "Company Added", "કંપની સફળતાપૂર્વક save થઈ.");
      }

      setShowForm(false);
      setEditId(null);
      setFormData(EMPTY_FORM);
    } catch (e) {
      showMessage("error", "Save Failed", e.message);
    } finally {
      setSaving(false);
    }
  };

  // DELETE COMPANY
  const deleteCompany = async id => {
    if (!window.confirm("શું તમે આ કંપની delete કરવા માંગો છો?")) return;

    try {
      const old = companies.find(c => c._id === id);

      await apiRequest(`${API_URL}/${id}`, { method: "DELETE" });

      setCompanies(p => p.filter(c => c._id !== id));
      addActivity("Deleted", old?.companyName || "Company");

      showMessage("success", "Company Deleted", "કંપની delete થઈ ગઈ.");
    } catch (e) {
      showMessage("error", "Delete Failed", e.message);
    }
  };

  // OPEN COLUMN RENAME POPUP
  const openRenameColumn = key => {
    setRenameColumn({
      open: true,
      key,
      name: getColumnLabel(key)
    });
    setColumnMenuOpen(null);
  };

  // SAVE COLUMN RENAME
  const saveColumnRename = async e => {
    e.preventDefault();

    if (!currentCompany?._id) return;

    const newLabel = renameColumn.name.trim();

    if (!newLabel) {
      return showMessage("error", "Name Required", "Column name ખાલી ન રાખો.");
    }

    if (newLabel.length > 40) {
      return showMessage(
        "error",
        "Name Too Long",
        "Column name 40 characters થી ઓછું હોવું જોઈએ."
      );
    }

    try {
      const response = await apiRequest(
        `${API_URL}/${currentCompany._id}/columns/rename`,
        {
          method: "PUT",
          body: JSON.stringify({
            columnKey: renameColumn.key,
            newLabel
          })
        }
      );

      const updatedLabels = response.columnLabels || {
        ...columnLabels,
        [renameColumn.key]: newLabel
      };

      setColumnLabels(updatedLabels);

      setCurrentCompany(prev => ({
        ...prev,
        columnLabels: updatedLabels
      }));

      setRenameColumn({ open: false, key: "", name: "" });

      showMessage(
        "success",
        "Column Renamed",
        `Column નું નામ "${newLabel}" થઈ ગયું.`
      );
    } catch (error) {
      showMessage("error", "Rename Failed", error.message);
    }
  };

  // OPEN COLUMN DELETE CONFIRMATION
  const openDeleteColumn = key => {
    setDeleteColumn({ open: true, key });
    setColumnMenuOpen(null);
  };


// DELETE COLUMN FOR LOGGED-IN USER ONLY
const confirmDeleteColumn = async () => {
  if (!currentCompany?._id || !deleteColumn.key) return;

  const key = deleteColumn.key;
  const oldLabel = getColumnLabel(key);

  try {
    const response = await apiRequest(
      `${API_URL}/${currentCompany._id}/columns/${key}`,
      { method: "DELETE" }
    );

    const updatedOrder = Array.isArray(response.columnOrder)
      ? response.columnOrder
      : columnOrder.filter(col => col !== key);

    const updatedDeleted = Array.isArray(response.deletedColumns)
      ? response.deletedColumns
      : [...deletedColumns, key];

    // Renamed column label સુરક્ષિત રાખવો
    const updatedLabels = {
      ...columnLabels,
      ...(response.columnLabels || {})
    };

    setColumnOrder(updatedOrder);
    setDeletedColumns(updatedDeleted);
    setColumnLabels(updatedLabels);

    setCurrentCompany(prev => ({
      ...prev,
      columnOrder: updatedOrder,
      deletedColumns: updatedDeleted,
      columnLabels: updatedLabels
    }));

    if (!updatedOrder.includes(sortConfig.key)) {
      setSortConfig({
        key: updatedOrder[0] || "companyName",
        direction: "asc"
      });
    }

    setDeleteColumn({ open: false, key: "" });

    showMessage(
      "success",
      "Column Deleted",
      `"${oldLabel}" column તમારા account માંથી delete થયું. Company records સુરક્ષિત છે.`
    );
  } catch (error) {
    showMessage("error", "Delete Failed", error.message);
  }
};

  // OPEN INDUSTRY EDITOR
  const openIndustryEditor = (mode, name = "") => {
    setIndustryEditor({ open: true, mode, oldName: name, name });
  };

  // ADD / EDIT INDUSTRY
  const saveIndustry = async e => {
    e.preventDefault();
    if (industrySaving) return;

    const name = industryEditor.name.trim();
    const old = industryEditor.oldName;

    if (!name) {
      return showMessage("error", "Industry Required", "Industry name ખાલી ન રાખો.");
    }

    if (industryEntries.some(
      ([n]) => n.toLowerCase() === name.toLowerCase() && n !== old
    )) {
      return showMessage("error", "Already Exists", "આ Industry પહેલેથી હાજર છે.");
    }

    if (industryEditor.mode === "add") {
      setDeletedIndustries(prev =>
        prev.filter(n => n.toLowerCase() !== name.toLowerCase())
      );

      setCustomIndustries(prev => [...new Set([...prev, name])]);
      addActivity("Industry Added", name);

      setIndustryEditor({ open: false, mode: "add", oldName: "", name: "" });

      showMessage(
        "success",
        "Industry Added",
        `${name} industry ઉમેરાઈ ગઈ. તેમાં હાલ 0 companies છે.`
      );
      return;
    }

    const count = industryEntries.find(([n]) => n === old)?.[1] || 0;

    if (count === 0) {
      setDeletedIndustries(prev => [...new Set([...prev, old])]);
      setCustomIndustries(prev => [
        ...new Set([...prev.filter(n => n !== old), name])
      ]);

      addActivity("Industry Renamed", `${old} → ${name}`);
      setIndustryEditor({ open: false, mode: "add", oldName: "", name: "" });

      showMessage("success", "Industry Updated", "Industry name update થયું.");
      return;
    }

    try {
      setIndustrySaving(true);

      const affectedCompanies = companies.filter(
        company => normalizeIndustry(company.industry) === old
      );

      for (const c of affectedCompanies) {
        const payload = {
          companyName: c.companyName || "",
          email: String(c.email || "").trim().toLowerCase(),
          phone: String(c.phone || ""),
          address: c.address || "",
          industry: name
        };

        await apiRequest(`${API_URL}/${c._id}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
      }

      setCompanies(prev =>
        prev.map(company =>
          normalizeIndustry(company.industry) === old
            ? { ...company, industry: name }
            : company
        )
      );

      setCustomIndustries(prev => prev.filter(n => n !== old));
      setDeletedIndustries(prev => [...new Set([...prev, old])]);

      addActivity("Industry Renamed", `${old} → ${name}`);
      setIndustryEditor({ open: false, mode: "add", oldName: "", name: "" });

      showMessage(
        "success",
        "Industry Updated",
        `Industry અને તેની ${affectedCompanies.length} companies સફળતાપૂર્વક update થઈ ગઈ.`
      );
    } catch (error) {
      console.error("Industry update error:", error);
      await loadCompanies();
      showMessage("error", "Industry Update Failed", error.message);
    } finally {
      setIndustrySaving(false);
    }
  };

  // DELETE INDUSTRY
  const deleteIndustry = name => {
    const count = industryEntries.find(([n]) => n === name)?.[1] || 0;

    if (count > 0) {
      showMessage(
        "error",
        "Cannot Delete Industry",
        `"${name}" માં ${count} companies છે. પહેલા companies ને બીજી industry માં move કરો. Records સુરક્ષિત છે; કોઈ record delete થશે નહીં.`
      );
      return;
    }

    if (!window.confirm(`શું તમે "${name}" industry delete કરવા માંગો છો?`)) {
      return;
    }

    setDeletedIndustries(p => [...new Set([...p, name])]);
    setCustomIndustries(p => p.filter(n => n !== name));
    addActivity("Industry Deleted", name);

    showMessage("success", "Industry Deleted", `${name} industry delete થઈ ગઈ.`);
  };

  // OPEN INDUSTRY DETAILS
  const openIndustry = name => {
    setSelectedIndustry(name);
    setIndustrySearch("");
    setDetailPage(1);
    setIndustrySort({ key: "companyName", direction: "asc" });
    setIndustryModal(true);
  };

  // NAVIGATION
  const navigate = id => {
    setActiveMenu(id);
    if (id === "chats") {
  setSelectedChatCompany(null);
  setChatMessages([]);
  loadChatCompanies();
}
    setSearch("");
    setCompanyPage(1);
    setIndustryCardSearch("");
    setIndustryFilter("");
    setIndustryPage(1);
    setColumnMenuOpen(null);
  };
  // ================= LOAD CHAT COMPANIES =================
const loadChatCompanies = async () => {
  if (!currentCompany?._id) return;

  try {
    setChatsLoading(true);

    const response = await apiRequest(
      `http://localhost:5000/api/chats/companies/${currentCompany._id}`
    );

    const companyRows = Array.isArray(response) ? response : [];
    setChatCompanies(companyRows);

    // Restore each company's latest message preview after refresh/login.
    const latestPreviewMap = {};
    companyRows.forEach(company => {
      const latest = company.lastMessage;
      if (!latest) return;
      const senderId = latest.sender?._id || latest.sender;
      latestPreviewMap[String(company._id)] = {
        text: latest.message || (latest.attachments?.length
          ? `📎 ${latest.attachments.length} attachment(s)`
          : "Attachment"),
        senderName: latest.sender?.companyName ||
          (String(senderId) === String(currentCompany._id)
            ? (currentCompany.companyName || "You")
            : (company.companyName || "Company")),
        createdAt: latest.createdAt
      };
    });
    setChatLastMessages(previous => ({ ...previous, ...latestPreviewMap }));

    // Load persisted unread counts so notifications remain after refresh/login.
    const counts = await apiRequest(
      `http://localhost:5000/api/chats/unread-counts/${currentCompany._id}`
    );
    setChatUnreadCounts(
      counts && typeof counts === "object" && !Array.isArray(counts)
        ? counts
        : {}
    );
    await loadSentUnreadCounts();
  } catch (error) {
    showMessage("error", "Chats Loading Failed", error.message);
  } finally {
    setChatsLoading(false);
  }
};




// ================= SELECT CHAT COMPANY =================
const openPrivateChat = async (company) => {
  setSelectedChatCompany(company);
  setChatUnreadCounts(previous => ({
    ...previous,
    [String(company._id)]: 0
  }));
  setChatMessages([]);
  setChatText("");
  setSelectedAttachments([]);


  await loadChatMessages(company);
};

// ================= LOAD PRIVATE MESSAGES =================
const loadChatMessages = async (otherCompany) => {
  if (!currentCompany?._id || !otherCompany?._id) return;

  try {
    setMessagesLoading(true);

    const response = await apiRequest(
      `http://localhost:5000/api/chats/${currentCompany._id}/${otherCompany._id}`
    );

    if (Array.isArray(response)) {
      const latest = response[response.length - 1];
      if (latest) {
        const senderId = latest.sender?._id || latest.sender;
        const senderName = latest.sender?.companyName || (String(senderId) === String(currentCompany._id) ? (currentCompany.companyName || "You") : otherCompany.companyName);
        setChatLastMessages(previous => ({
          ...previous,
          [String(otherCompany._id)]: {
            text: latest.message || (latest.attachments?.length ? `📎 ${latest.attachments.length} attachment(s)` : "Attachment"),
            senderName,
            createdAt: latest.createdAt
          }
        }));
      }
      setChatMessages((prev) => {
  const messageMap = new Map();

  [...prev, ...response].forEach((msg) => {
  const key = String(
    msg._id || `${msg.createdAt}-${msg.sender}`
  );
  messageMap.set(key, msg);
});

  return Array.from(messageMap.values()).sort(
    (a, b) =>
      new Date(a.createdAt || 0).getTime() -
      new Date(b.createdAt || 0).getTime()
  );
});
    } else {
      setChatMessages([]);
    }
  } catch (error) {
    showMessage("error", "Messages Loading Failed", error.message);
  } finally {
    setMessagesLoading(false);
  }
};
  // SORT COMPANIES
  const sortCompanies = key =>
    setSortConfig(p => ({
      key,
      direction: p.key === key && p.direction === "asc" ? "desc" : "asc"
    }));

  // SORT INDUSTRY DETAILS
  const sortDetails = key =>
    setIndustrySort(p => ({
      key,
      direction: p.key === key && p.direction === "asc" ? "desc" : "asc"
    }));

    // USER-WISE EXPORT TO EXCEL
const exportToExcel = () => {
  const visibleColumns = columnOrder.filter(
    key => !deletedColumns.includes(key)
  );

  if (!companies.length) {
    return showMessage("error", "No Data", "Export કરવા માટે company data નથી.");
  }

  const headers = visibleColumns.map(key => getColumnLabel(key));

 const excelData = sortedCompanies.map((company, index) => {
    const row = {};

    visibleColumns.forEach((key, colIndex) => {
      row[headers[colIndex]] =
        key === "srNo" ? index + 1 : company[key] || "";
    });

    return row;
  });

  const worksheet = XLSX.utils.json_to_sheet(excelData, {
    header: headers
  });

  const workbook = XLSX.utils.book_new();

  worksheet["!cols"] = headers.map(() => ({ wch: 25 }));

  XLSX.utils.book_append_sheet(workbook, worksheet, "Companies");

  XLSX.writeFile(
    workbook,
    `${currentCompany?.companyName || "CompanyHub"}_Report.xlsx`
  );

  addActivity("Exported Excel", "User-wise Company Report");

  showMessage(
    "success",
    "Excel Exported",
    "તમારા column changes પ્રમાણે Excel export થઈ ગઈ."
  );
};


// USER-WISE PDF REPORT
const exportToPDF = () => {
  const visibleColumns = columnOrder.filter(
    key => !deletedColumns.includes(key)
  );

  if (!companies.length) {
    return showMessage("error", "No Data", "PDF બનાવવા માટે company data નથી.");
  }

  try {
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4"
    });

    const headers = visibleColumns.map(key => getColumnLabel(key));

    const body = sortedCompanies.map((company, index) =>
      visibleColumns.map(key =>
        key === "srNo" ? index + 1 : company[key] || "-"
      )
    );

    doc.setFontSize(20);
    doc.setTextColor(90, 35, 140);

    doc.text(
      `${currentCompany?.companyName || "CompanyHub"} - Company Report`,
      14,
      18
    );

    doc.setFontSize(10);
    doc.setTextColor(90, 90, 90);

    doc.text(`Total Companies: ${pageCompanies.length}`, 14, 26);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 32);

    autoTable(doc, {
      startY: 39,
      head: [headers],
      body,
      theme: "grid",
      styles: {
        fontSize: 8,
        cellPadding: 3,
        overflow: "linebreak"
      },
      headStyles: {
        fillColor: [91, 33, 145],
        textColor: [255, 255, 255],
        fontStyle: "bold"
      },
      margin: { left: 14, right: 14 }
    });

    window.open(doc.output("bloburl"), "_blank");

    addActivity("Opened PDF Report", "User-wise Company Report");

  } catch (error) {
    showMessage("error", "PDF Export Failed", error.message);
  }
};

  // DOWNLOAD COMPANY REPORT (CSV)
  const downloadReport = () => {
    if (!companies.length) {
      return showMessage("error", "No Data", "Report માટે company data નથી.");
    }

    const rows = [
      ["Company Name", "Email", "Phone", "Address", "Industry"],
      ...companies.map(c => [
        c.companyName, c.email, c.phone, c.address, c.industry
      ])
    ];

    const csv = rows.map(row =>
      row.map(v => `"${String(v || "").replace(/"/g, '""')}"`).join(",")
    ).join("\n");

    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" })
    );

    const a = document.createElement("a");
    a.href = url;
    a.download = "CompanyHub_Report.csv";
    a.click();

    URL.revokeObjectURL(url);

    addActivity("Downloaded Report", "All Companies");
    showMessage("success", "Report Downloaded", "CSV report download થઈ ગયો.");
  };

  // SIDEBAR MENUS
  const menus = [
    
    ["dashboard", "📊", "Dashboard"],
    ["companies", "🏢", "Companies"],
    ["chats", "💬", "Chats"],
    ["industry-dashboard", "📈", "Industry Analytics"],
    ["industry-cards", "🗂️", "Industry Cards"],
    ["company-map", "📍", "Company Map"],
    ["recent-activity", "📋", "Recent Activity"],
    ["reports", "📑", "Reports"],
    ["settings", "⚙️", "Settings"]
  ];

  const pageTitle = menus.find(m => m[0] === activeMenu)?.[2] || "Dashboard";

  if (!currentCompany) {
    return (
      <div className="company-login-page">
        <div className="login-orb login-orb-one"></div>
        <div className="login-orb login-orb-two"></div>
        <div className="login-orb login-orb-three"></div>
        <div className="login-grid"></div>

        <div className="company-login-layout">
          <div className="login-brand-section">
            <div className="login-brand-tag">
              <span className="brand-live-dot"></span>
              COMPANY MANAGEMENT SYSTEM
            </div>

            <div className="login-brand-icon">🏢</div>
            <h1>Company<span>Hub</span></h1>

            <h2>Manage Smarter.<br /><span>Grow Faster.</span></h2>

            <p>
              Your complete company management platform.
              Manage companies, explore industries and track
              everything from one powerful dashboard.
            </p>

            <div className="login-feature-list">
              <div className="login-feature"><span>✦</span> Smart Company Management</div>
              <div className="login-feature"><span>✦</span> Industry Analytics</div>
              <div className="login-feature"><span>✦</span> Powerful Dashboard</div>
            </div>

            <div className="login-brand-footer">
              <span>●</span> SMART BUSINESS MANAGEMENT
            </div>
          </div>

          <div className="company-login-card">
            <div className="login-card-top">
              <div className="login-card-logo">🔐</div>
              <span className="login-secure-badge"><span></span> SECURE LOGIN</span>
            </div>

            <div className="login-heading">
              <h2>Welcome Back!</h2>
              <p>Sign in to access your company dashboard.</p>
            </div>

            <form onSubmit={handleCompanyLogin}>
              <div className="login-input-group">
                <label>Company Email</label>
                <div className="login-input-wrapper">
                  <span className="login-input-icon">✉</span>
                  <input
                    type="email"
                    placeholder="Enter your company email"
                    value={loginEmail}
                    onChange={e => setLoginEmail(e.target.value)}
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div className="login-input-group">
                <label>Password</label>
                <div className="login-input-wrapper">
                  <span className="login-input-icon">🔒</span>
                  <input
                    type={showLoginPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />

                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() => setShowLoginPassword(p => !p)}
                    aria-label={showLoginPassword ? "Hide password" : "Show password"}
                    title={showLoginPassword ? "Hide Password" : "Show Password"}
                  >
                    {showLoginPassword ? "🙈" : "👁️"}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="company-login-error">
                  <span>⚠</span> {loginError}
                </div>
              )}

              <button
                type="submit"
                className="company-login-submit"
                disabled={loginLoading}
              >
                {loginLoading ? (
                  <>
                    <span className="login-spinner"></span>
                    Please Wait...
                  </>
                ) : (
                  <>
                    Login to Dashboard
                    <span className="login-button-arrow">→</span>
                  </>
                )}
              </button>
            </form>

            <div className="login-card-divider">
              <span></span>
              <small>COMPANYHUB PORTAL</small>
              <span></span>
            </div>

            <div className="company-login-footer">
              <span>✦</span> © CompanyHub 2026
              <p>Manage Smarter. Grow Faster.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // MAIN DASHBOARD START
  return (
    <div className="App">
      <style>{`
        .purple-modal-overlay {
          position: fixed;
          inset: 0;
          z-index: 9998;
          background: rgba(10,5,20,.82);
          backdrop-filter: blur(7px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 18px;
          overflow-y: auto;
        }

        .purple-modal {
          position: relative;
          width: 100%;
          max-width: 850px;
          max-height: 92vh;
          overflow-y: auto;
          color: white;
          background: linear-gradient(145deg,#170d27,#2e1050 65%,#171020);
          border: 1px solid rgba(192,132,252,.45);
          border-radius: 22px;
          padding: 28px;
          box-shadow: 0 25px 80px rgba(0,0,0,.55);
          margin: auto;
        }

        .purple-modal h2 { color: white; margin-top: 0; }
        .purple-modal p { color: #d8b4fe; }

        .purple-modal input,
        .purple-modal select {
          background: #21152f;
          color: white;
          border: 1px solid #7040a0;
          border-radius: 9px;
          padding: 11px;
        }

        .purple-modal input::placeholder { color: #c4b5d5; }

        .purple-modal table {
          width: 100%;
          border-collapse: collapse;
          color: #f5eaff;
          min-width: 580px;
        }

        .purple-modal th {
          color: #e9d5ff;
          background: #3b1760;
          padding: 12px;
          cursor: pointer;
          text-align: left;
        }

        .purple-modal td {
          border-bottom: 1px solid rgba(216,180,254,.18);
          padding: 12px;
        }

        .industry-modal-pagination {
          display: flex;
          justify-content: center;
          flex-wrap: wrap;
          gap: 7px;
          margin-top: 18px;
        }

        .industry-modal-pagination button {
          border: 1px solid #8b5cf6;
          background: #241438;
          color: white;
          padding: 8px 13px;
          border-radius: 8px;
          cursor: pointer;
        }

        .industry-modal-pagination button.active {
          background: #9333ea;
          border-color: #c084fc;
        }

        .industry-modal-pagination button:disabled {
          opacity: .4;
          cursor: not-allowed;
        }

        .purple-close {
          position: absolute;
          top: 14px;
          right: 16px;
          border: 0;
          background: #9333ea;
          color: white;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          font-size: 23px;
          cursor: pointer;
        }

        .purple-form-modal {
          max-width: 600px;
          background: linear-gradient(145deg,#170d27,#351052 65%,#171020);
        }

        .purple-form-modal .form-container input,
        .purple-form-modal .form-container select {
          width: 100%;
          box-sizing: border-box;
          margin: 8px 0;
          padding: 13px;
          border-radius: 9px;
          border: 1px solid #8050aa;
          background: #21152f;
          color: white;
        }

        .industry-search-input {
          width: 100%;
          max-width: 360px;
          box-sizing: border-box;
          margin: 12px 0 18px;
        }

        .modal-table-wrapper { overflow-x: auto; }

        .industry-management-tools {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
          align-items: center;
          margin: 18px 0;
        }

        .industry-management-tools input,
        .industry-management-tools select {
          padding: 11px;
          border-radius: 9px;
          border: 1px solid #9b70bd;
          background: #21152f;
          color: #fff;
        }

        .industry-add-btn {
          background: linear-gradient(135deg,#9333ea,#ec4899);
          color: #fff;
          border: 0;
          padding: 12px 18px;
          border-radius: 10px;
          font-weight: 700;
          cursor: pointer;
        }

        .industry-card-content { cursor: pointer; }

        .industry-action-buttons {
          display: flex;
          gap: 10px;
          justify-content: center;
          flex-wrap: wrap;
          padding-top: 15px;
          border-top: 1px solid rgba(168,85,247,.18);
        }

        .industry-action-buttons button:disabled {
          opacity: .5;
          cursor: not-allowed;
        }

        .industry-empty-note { padding: 20px; color: #c4b5d5; }

        .single-page-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 20px;
        }

        .logged-company-name {
          color: #fff;
          font-weight: 700;
          background: rgba(147,51,234,.3);
          border: 1px solid rgba(192,132,252,.5);
          padding: 10px 14px;
          border-radius: 10px;
          display: inline-block;
        }

        .purple-black-header {
          position: relative;
          width: 100%;
          box-sizing: border-box;
          display: flex;
          flex-direction: row;
          order: 0;
        }

        .dashboard-container { display: block; width: 100%; }
        .dashboard-main { width: 100%; box-sizing: border-box; }

        .company-search {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
          max-width: 430px;
          margin: 18px 0 22px;
          padding: 4px;
          border-radius: 14px;
          background: linear-gradient(135deg,#9333ea,#c026d3);
          box-shadow: 0 8px 24px rgba(147,51,234,.18);
          transition: .25s ease;
        }

        .company-search:focus-within {
          box-shadow: 0 0 0 3px rgba(192,132,252,.2),0 10px 28px rgba(147,51,234,.3);
          transform: translateY(-2px);
        }

        .company-search-icon {
          position: absolute;
          left: 17px;
          z-index: 1;
          color: #d8b4fe;
          font-size: 25px;
          pointer-events: none;
        }

        .company-search input {
          width: 100%;
          min-width: 0;
          padding: 14px 45px 14px 48px;
          border: 1px solid rgba(216,180,254,.25);
          border-radius: 11px;
          outline: none;
          color: #fff;
          background: #170d27;
          font-size: 14px;
          transition: .25s ease;
        }

        .company-search input::placeholder { color: #a99ab9; }

        .company-search-clear {
          position: absolute;
          right: 10px;
          width: 30px;
          height: 30px;
          border: 0;
          border-radius: 8px;
          color: white;
          background: rgba(147,51,234,.45);
          cursor: pointer;
          font-size: 18px;
          transition: .2s ease;
        }

        .company-search-clear:hover {
          background: #9333ea;
          transform: rotate(90deg);
        }

        .company-table th {
          cursor: grab;
          user-select: none;
          transition: background .2s ease,box-shadow .2s ease;
        }

        .company-table th:active { cursor: grabbing; }

        .company-table th.dragging-column {
          opacity: .45;
          background: #581c87;
        }

        .company-table th.drag-over-column {
          box-shadow: inset 3px 0 0 #c084fc;
          background: #4c1d95;
        }

        .company-table th .column-drag-hint {
          display: inline-block;
          margin-right: 7px;
          color: #c084fc;
          font-size: 12px;
          opacity: .8;
        }

        /* THREE DOT COLUMN MENU */
        .column-header-inner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 9px;
          position: relative;
          min-width: 100%;
        }

        .column-header-title {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
        }

        .column-menu-wrap {
          position: relative;
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
        }

        .column-menu-trigger {
          width: 27px;
          height: 27px;
          border: 1px solid rgba(216,180,254,.3);
          border-radius: 7px;
          background: rgba(147,51,234,.28);
          color: #fff;
          font-size: 20px;
          line-height: 18px;
          cursor: pointer;
          display: inline-flex;
          justify-content: center;
          align-items: center;
          padding: 0;
        }

        .column-menu-trigger:hover {
          background: #9333ea;
          border-color: #d8b4fe;
        }

        
.column-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 10010;
  min-width: 145px;
  display: flex !important;
  flex-direction: column !important;
  align-items: stretch !important;
  gap: 5px;
  padding: 8px;
  border: 1px solid rgba(192,132,252,.5);
  border-radius: 10px;
  background: #21112f;
  box-shadow: 0 12px 30px rgba(0,0,0,.45);
}

.column-dropdown button {
  display: block !important;
  width: 100% !important;
  box-sizing: border-box !important;
  flex: 0 0 auto !important;
  border: 0;
  border-radius: 7px;
  padding: 10px 12px;
  text-align: left;
  color: #f5eaff;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  white-space: nowrap;
}

.column-dropdown button:hover {
  background: #51217b;
}

.column-dropdown button.column-delete-option {
  color: #fca5a5;
}

.column-dropdown button.column-delete-option:hover {
  background: #7f1d1d;
}


        .column-action-modal {
          max-width: 430px;
          padding: 30px;
        }

        .column-action-modal input {
          display: block;
          box-sizing: border-box;
          width: 100%;
          margin: 18px 0;
          padding: 13px;
          color: white;
          background: #21152f;
          border: 1px solid #8050aa;
          border-radius: 9px;
          outline: none;
        }

        .column-action-modal input:focus {
          border-color: #c084fc;
          box-shadow: 0 0 0 3px rgba(168,85,247,.18);
        }

        .column-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          flex-wrap: wrap;
          margin-top: 22px;
        }

        .column-modal-actions button {
          border: 1px solid transparent;
          border-radius: 9px;
          padding: 11px 18px;
          color: white;
          font-weight: 700;
          cursor: pointer;
        }

        .column-cancel-btn {
          background: #3b3150;
          border-color: #76618f !important;
        }

        .column-save-btn {
          background: linear-gradient(135deg,#7e22ce,#a855f7);
        }

        .column-confirm-delete-btn {
          background: linear-gradient(135deg,#b91c1c,#ef4444);
        }

        .column-modal-actions button:disabled {
          opacity: .55;
          cursor: not-allowed;
        }

        .company-row-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .company-edit-btn,
        .company-delete-btn {
          border: 1px solid transparent;
          padding: 9px 14px;
          border-radius: 9px;
          color: white;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          transition: transform .2s ease,box-shadow .2s ease;
          white-space: nowrap;
        }

        .company-edit-btn {
          background: linear-gradient(135deg,#7e22ce,#a855f7);
          border-color: rgba(216,180,254,.45);
        }

        .company-delete-btn {
          background: linear-gradient(135deg,#b91c1c,#ef4444);
          border-color: rgba(252,165,165,.45);
        }

        .company-edit-btn:hover { box-shadow: 0 7px 18px rgba(147,51,234,.35); }
        .company-delete-btn:hover { box-shadow: 0 7px 18px rgba(239,68,68,.3); }

        .company-edit-btn:hover,
        .company-delete-btn:hover { transform: translateY(-2px); }

        .company-edit-btn:active,
        .company-delete-btn:active { transform: scale(.97); }

        .company-popup {
          position: fixed;
          right: 22px;
          top: 22px;
          z-index: 10001;
          display: flex;
          align-items: flex-start;
          gap: 18px;
          max-width: 390px;
          padding: 16px 18px;
          color: #fff;
          background: #21152f;
          border: 1px solid #a855f7;
          border-left: 4px solid #a855f7;
          border-radius: 12px;
          box-shadow: 0 12px 35px rgba(0,0,0,.4);
        }

        .company-popup.error { border-left-color: #ef4444; }
        .company-popup p { margin: 5px 0 0; color: #d8b4fe; }
        .company-popup button {
          border: 0;
          background: transparent;
          color: #fff;
          font-size: 22px;
          cursor: pointer;
        }

        @media(max-width:650px) {
          .purple-modal { padding: 22px 14px; }
          .company-search { max-width: 100%; }
          .company-row-actions { min-width: 145px; }
          .column-action-modal { padding: 25px 18px; }
        }
      `}</style>

      {/* SIDEBAR */}
      <aside className="sidebar">
        <div className="sidebar-logo">🏢 CompanyHub</div>

        <div className="sidebar-menu">
          <p className="menu-title">MAIN MENU</p>

          {menus.map(([id, icon, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className={`menu-item ${activeMenu === id ? "active" : ""}`}
              onClick={e => {
                e.preventDefault();
                navigate(id);
              }}
            >
              <span>{icon}</span> {label}
            </a>
          ))}
        </div>

        <div className="sidebar-footer">
          Company Management
          <br />
          <span>COMPANY PANEL</span>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="main-content">
        <div className="dashboard-container">

          {/* HEADER */}
          <header className="purple-black-header">
            <div className="header-auth-buttons">
              <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={() => setNotificationBellOpen(value => !value)}
                  aria-label="Notifications"
                  title="Notifications"
                  style={{
                    position: "relative", width: "42px", height: "42px",
                    borderRadius: "50%", border: "1px solid rgba(216,180,254,.45)",
                    background: "rgba(147,51,234,.18)", color: "#f3e8ff",
                    fontSize: "21px", cursor: "pointer", display: "inline-flex",
                    alignItems: "center", justifyContent: "center", marginRight: "10px"
                  }}
                >
                  <span aria-hidden="true">🔔</span>
                  {(Object.values(chatUnreadCounts).reduce((sum, count) => sum + (Number(count) || 0), 0) + callNotifications.filter(item => !item.read).length) > 0 && (
                    <span style={{
                      position: "absolute", top: "-5px", right: "-5px", minWidth: "19px",
                      height: "19px", padding: "0 4px", borderRadius: "20px",
                      background: "#ef4444", color: "#fff", fontSize: "11px",
                      fontWeight: 800, display: "flex", alignItems: "center",
                      justifyContent: "center", border: "2px solid #170d24"
                    }}>
                      {Math.min(99, Object.values(chatUnreadCounts).reduce((sum, count) => sum + (Number(count) || 0), 0) + callNotifications.filter(item => !item.read).length)}
                    </span>
                  )}
                </button>

                {notificationBellOpen && (
                  <div style={{
                    position: "absolute", top: "50px", right: "8px", zIndex: 5000,
                    width: "310px", maxWidth: "calc(100vw - 35px)", maxHeight: "360px",
                    overflowY: "auto", background: "#160d22", color: "#f8fafc",
                    border: "1px solid rgba(168,85,247,.55)", borderRadius: "13px",
                    boxShadow: "0 14px 35px rgba(0,0,0,.45)", padding: "12px"
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "3px 2px 10px", borderBottom: "1px solid rgba(255,255,255,.12)" }}>
                      <strong style={{ fontSize: "14px" }}>Notifications</strong>
                      <button type="button" onClick={() => setNotificationBellOpen(false)} aria-label="Close notifications" style={{ border: 0, background: "transparent", color: "#ddd", fontSize: "20px", cursor: "pointer" }}>×</button>
                    </div>
                    {callNotifications.map(callNotice => (
                      <button
                        type="button"
                        key={callNotice.callId}
                        onClick={() => {
                          setCallNotifications(previous => previous.map(item =>
                            item.callId === callNotice.callId ? { ...item, read: true } : item
                          ));
                          setNotificationBellOpen(false);
                          setActiveMenu("chats");
                          const callerCompany = chatCompanies.find(item => String(item._id) === String(callNotice.fromCompanyId));
                          if (callerCompany) openPrivateChat(callerCompany);
                        }}
                        style={{ width: "100%", textAlign: "left", padding: "11px 7px", border: 0, borderBottom: "1px solid rgba(255,255,255,.1)", background: callNotice.read ? "transparent" : "rgba(147,51,234,.16)", color: "#f8fafc", cursor: "pointer", borderRadius: "7px" }}
                      >
                        <strong style={{ display: "block", fontSize: "13px" }}>📞 {callNotice.callType === "video" ? "Video" : "Audio"} call</strong>
                        <span style={{ display: "block", marginTop: "4px", color: "#d8b4fe", fontSize: "12px" }}>{callNotice.companyName} એ તમને call કર્યો હતો</span>
                        <span style={{ display: "block", marginTop: "4px", color: "#a78bfa", fontSize: "11px" }}>{callNotice.read ? "Viewed" : "New call notification"}</span>
                      </button>
                    ))}
                    {Object.entries(chatUnreadCounts)
                      .filter(([, count]) => Number(count) > 0)
                      .sort(([aId], [bId]) => {
                        const aDate = chatLastMessages[String(aId)]?.createdAt || 0;
                        const bDate = chatLastMessages[String(bId)]?.createdAt || 0;
                        return new Date(bDate).getTime() - new Date(aDate).getTime();
                      })
                      .map(([companyId, count]) => {
                        const company = chatCompanies.find(item => String(item._id) === String(companyId)) || companies.find(item => String(item._id) === String(companyId));
                        const latestNotice = chatLastMessages[String(companyId)];
                        return (
                          <button
                            type="button"
                            key={companyId}
                            onClick={() => {
                              if (company) {
                                setNotificationBellOpen(false);
                                setActiveMenu("chats");
                                openPrivateChat(company);
                              }
                            }}
                            style={{ width: "100%", textAlign: "left", padding: "11px 7px", border: 0, borderBottom: "1px solid rgba(255,255,255,.1)", background: "transparent", color: "#f8fafc", cursor: company ? "pointer" : "default", borderRadius: "7px" }}
                          >
                            <strong style={{ display: "block", fontSize: "13px" }}>💬 {company?.companyName || latestNotice?.senderName || "Company"}</strong>
                            <span style={{ display: "block", marginTop: "4px", color: "#c4b5fd", fontSize: "12px", overflowWrap: "anywhere" }}>
                              {latestNotice?.text || "New message"}
                            </span>
                            <span style={{ display: "block", marginTop: "4px", color: "#a78bfa", fontSize: "11px" }}>
                              {count} unread message{Number(count) === 1 ? "" : "s"}
                            </span>
                          </button>
                        );
                      })}
                    {callNotifications.length === 0 && !Object.values(chatUnreadCounts).some(count => Number(count) > 0) && (
                      <p style={{ margin: "14px 4px 5px", color: "#c4b5fd", fontSize: "13px", textAlign: "center" }}>No new notifications</p>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="logged-company-name"
                onClick={() => setShowCompanyDetails(true)}
                title="View Company Details"
                style={{ cursor: "pointer", fontFamily: "inherit", fontSize: "14px" }}
              >
                🏢 {currentCompany.companyName}
                <span style={{ marginLeft: "8px" }}>ⓘ</span>
              </button>

              <button className="logout-btn" onClick={handleCompanyLogout}>
                ↪ Logout
              </button>
            </div>

            <div className="header-brand">
              <span className="header-label">✦ COMPANY PANEL</span>
              <h1>🏢 CompanyHub</h1>
              <h2 className="header-tagline">Manage Smarter. Grow Faster.</h2>
              <p className="header-description">
                Your complete company management dashboard.
                Track, organize and manage all your registered
                companies in one place.
              </p>
            </div>

            <div className="header-stats">
              <div className="header-stat">
                <span>🏢</span>
                <div><strong>{companies.length}</strong><small>Total Companies</small></div>
              </div>

              <div className="header-stat">
                <span>📊</span>
                <div><strong>{industryEntries.length}</strong><small>Total Industries</small></div>
              </div>
            </div>

            <div className="header-cartoon">
              <img src={cartoon} alt="CompanyHub Cartoon" />
            </div>
          </header>

          {/* DASHBOARD MAIN */}
          <main className="dashboard-main">
            <div className="single-page-heading">
              <div>
                <h2>{pageTitle}</h2>
                <p>CompanyHub Management Portal</p>
              </div>
            </div>

            {/* DASHBOARD PAGE */}
            {activeMenu === "dashboard" && (
              <section id="dashboard">
                <section className="welcome-section">
                  <h2>Welcome to Company Dashboard 💜</h2>
                  <p>Manage your registered companies in one place.</p>
                </section>

                {/* CHARTS */}
                <section className="dashboard-charts">
                  <div className="dashboard-chart-card">
                    <h3>🍩 Industry Distribution</h3>
                    <p className="chart-subtitle">Companies distribution by industry</p>

                    {barChartData.length ? (
                      <ResponsiveContainer width="100%" height={280}>
                        <PieChart>
                          <Pie
                            data={barChartData}
                            dataKey="count"
                            nameKey="industry"
                            cx="50%"
                            cy="50%"
                            innerRadius={65}
                            outerRadius={100}
                            paddingAngle={4}
                            stroke="none"
                            cursor="pointer"
                            onClick={d => openIndustry(
                              d?.industry || d?.name || d?.payload?.industry
                            )}
                          >
                            {barChartData.map(d => (
                              <Cell key={d.industry} fill={d.color} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <p>{loading ? "Loading..." : "No Industry Data Available"}</p>
                    )}
                  </div>

                  <div className="dashboard-chart-card">
                    <h3>📊 Industry Overview</h3>
                    <p className="chart-subtitle">Number of companies in each industry</p>

                    {barChartData.length ? (
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart
                          data={barChartData}
                          margin={{ top: 15, right: 15, left: -15, bottom: 55 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="industry" angle={-30} textAnchor="end" interval={0} />
                          <YAxis allowDecimals={false} />
                          <Tooltip />
                          <Bar
                            dataKey="count"
                            name="Companies"
                            radius={[7, 7, 0, 0]}
                            cursor="pointer"
                            onClick={d => openIndustry(d?.industry || d?.payload?.industry)}
                          >
                            {barChartData.map(d => (
                              <Cell key={d.industry} fill={d.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <p>{loading ? "Loading..." : "No Industry Data Available"}</p>
                    )}
                  </div>
                </section>

                <section className="dashboard-top">
                  <button className="add-company-btn" onClick={openAddCompany}>
                    + Add Company
                  </button>
                </section>

                <section className="stats-grid">
                  <div className="stats-card">
                    <div className="stats-icon">🏢</div>
                    <h3>Total Companies</h3>
                    <h1>{companies.length}</h1>
                  </div>

                  <div className="stats-card">
                    <div className="stats-icon">🗂️</div>
                    <h3>Total Industries</h3>
                    <h1>{industryEntries.length}</h1>
                  </div>
                </section>
              </section>
            )}

            {/* COMPANIES PAGE */}
            {activeMenu === "companies" && (
              <section className="companies-section">
                <div className="section-heading">
                  <h2>🏢 Manage Companies</h2>
                  <button className="add-company-btn" onClick={openAddCompany}>
                    + Add Company
                  </button>
                </div>

<div
  className="restore-columns-toolbar"
  style={{
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
    margin: "15px 0"
  }}
>
  {deletedColumns.length > 0 && (
    <button
      type="button"
      className="restore-columns-btn"
      onClick={() => {
        setSelectedRestoreColumns([]);
        setShowRestoreColumns(true);
      }}
    >
      ♻️ Restore Columns ({deletedColumns.length})
    </button>
  )}

  <button
    type="button"
    onClick={exportToExcel}
    style={{
      padding: "11px 18px",
      border: "1px solid #22c55e",
      borderRadius: "9px",
      background: "linear-gradient(135deg,#15803d,#22c55e)",
      color: "#fff",
      fontWeight: "700",
      cursor: "pointer"
    }}
  >
    📊 Export Excel
  </button>

  <button
    type="button"
    onClick={exportToPDF}
    style={{
      padding: "11px 18px",
      border: "1px solid #c084fc",
      borderRadius: "9px",
      background: "linear-gradient(135deg,#7e22ce,#a855f7)",
      color: "#fff",
      fontWeight: "700",
      cursor: "pointer"
    }}
  >
    📄 PDF
  </button>
</div>


                <div className="company-search">
                  <span className="company-search-icon" aria-hidden="true">⌕</span>
                  <input
                    type="text"
                    placeholder="Search by company, email, phone, address or industry..."
                    value={search}
                    onChange={e => {
                      setSearch(e.target.value);
                      setCompanyPage(1);
                    }}
                    aria-label="Search companies"
                  />

                  {search && (
                    <button
                      type="button"
                      className="company-search-clear"
                      onClick={() => {
                        setSearch("");
                        setCompanyPage(1);
                      }}
                      aria-label="Clear search"
                      title="Clear search"
                    >
                      ×
                    </button>
                  )}
                </div>

                {columnOrderSaving && (
                  <div className="column-order-saving">
                    <span>⏳</span> Saving new column order...
                  </div>
                )}

                {loading ? (
                  <p>Loading companies...</p>
                ) : (
                  <>
    <div className="restore-columns-toolbar">
      <button
        type="button"
        className="restore-columns-btn"
        onClick={() => {
          setSelectedRestoreColumns([]);
          setShowRestoreColumns(true);
        }}
      >
        ♻️ Restore Columns
      </button>
    </div>
                  
                  <div className="company-table-wrapper">
                    <table className="company-table">
                      <thead>
                        <tr>
                          {columnOrder.map(key => (
                            <th
                              key={key}
                              draggable
                              className={`${draggedColumn === key ? "column-dragging" : ""}`}
                              title="Drag to move this column • Click to sort"
                              onDragStart={e => handleColumnDragStart(e, key)}
                              onDragEnd={() => setDraggedColumn(null)}
                              onDragOver={e => {
                                e.preventDefault();
                                e.dataTransfer.dropEffect = "move";
                                e.currentTarget.classList.add("column-drag-over");
                              }}
                              onDragLeave={e => e.currentTarget.classList.remove("column-drag-over")}
                              onDrop={e => {
                                e.currentTarget.classList.remove("column-drag-over");
                                handleColumnDrop(e, key);
                              }}
                              onClick={() => sortCompanies(key)}
                            >
                              <div className="column-header-inner">
                                <span className="column-header-title">
                                  {getColumnLabel(key)}

                                  {sortConfig.key === key
                                    ? sortConfig.direction === "asc" ? " ▲" : " ▼"
                                    : ""}
                                </span>

                                <span
                                  className="column-menu-wrap"
                                  onClick={e => e.stopPropagation()}
                                  onMouseDown={e => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    className="column-menu-trigger"
                                    title="Column options"
                                    aria-label={`Options for ${getColumnLabel(key)}`}
                                    onClick={e => {
                                      e.stopPropagation();
                                      setColumnMenuOpen(prev => prev === key ? null : key);
                                    }}
                                  >
                                    ⋮
                                  </button>

                                  {columnMenuOpen === key && (
                                    
<div
  className="column-dropdown"
  onClick={e => e.stopPropagation()}
>
  <button
    type="button"
    onClick={() => openRenameColumn(key)}
  >
    ✏️ Rename
  </button>

  <button
    type="button"
    className="column-delete-option"
    onClick={() => openDeleteColumn(key)}
  >
    🗑️ Delete
  </button>
</div>

                                  )}
                                </span>
                              </div>
                            </th>
                          ))}

                          <th>Actions</th>
                        </tr>
                      </thead>

                      <tbody>
                        {pageCompanies.length ? (
                          pageCompanies.map(company => (
                            <tr key={company._id}>
                              {columnOrder.map(key => (
                                <td key={key}>{company[key] || "-"}</td>
                              ))}

                              <td>
                                <div className="company-row-actions">
                                  <button
                                    type="button"
                                    className="company-edit-btn"
                                    onClick={() => editCompany(company)}
                                    title={`Edit ${company.companyName}`}
                                  >
                                    ✏️ Edit
                                  </button>

                                  <button
                                    type="button"
                                    className="company-delete-btn"
                                    onClick={() => deleteCompany(company._id)}
                                    title={`Delete ${company.companyName}`}
                                  >
                                    🗑️ Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={columnOrder.length + 1}>No companies found.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}

                <Pager
                  page={companyPage}
                  totalPages={companyTotalPages}
                  onChange={setCompanyPage}
                />
              </section>
            )}
              {/* ================= CHATS PAGE ================= */}
{activeMenu === "chats" && (
  <section className="chat-page">

    <div className="chat-layout">

      {/* LEFT SIDE - COMPANY LIST */}
      <div className="chat-sidebar">

        <div className="chat-sidebar-header">
          <div>
            <h2>Messages</h2>
            <p>Connect with other companies</p>
          </div>

          <span className="chat-count">
            {chatCompanies.length}
          </span>
        </div>

        <div className="chat-company-search-wrap">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={chatCompanySearch}
            onChange={event => setChatCompanySearch(event.target.value)}
            placeholder="Search messages or company..."
            aria-label="Search companies in message list"
          />
          {chatCompanySearch && (
            <button type="button" onClick={() => setChatCompanySearch("")} aria-label="Clear search" title="Clear search">×</button>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, padding: "8px 12px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 8, padding: "8px 12px", flexWrap: "wrap" }}>
  <button
    type="button"
    onClick={() => {
      setShowArchivedChats(false);
      setShowStatusPage(false);
    }}
    className={!showArchivedChats && !showStatusPage ? "chat-feature-active" : "chat-feature-button"}
  >
    Chats
  </button>

  <button
    type="button"
    onClick={() => {
      setShowArchivedChats(true);
      setShowStatusPage(false);
    }}
    className={showArchivedChats && !showStatusPage ? "chat-feature-active" : "chat-feature-button"}
  >
    Archived
  </button>

  <button
    type="button"
    onClick={() => setShowStatusPage(true)}
    className={showStatusPage ? "chat-feature-active" : "chat-feature-button"}
  >
    ＋ My Status
  </button>
</div>
        </div>
        <div className="chat-company-list">
          {chatsLoading ? (
            <div className="chat-empty">Loading companies...</div>
          ) : chatCompanies.length === 0 ? (
            <div className="chat-empty">No other companies found.</div>
          ) : filteredChatCompanies.length === 0 ? (
            <div className="chat-empty">No matching company or message found.</div>
          ) : (
            filteredChatCompanies.map(company => (
              <button
                type="button"
                key={company._id}
                className={`chat-company-item ${selectedChatCompany?._id === company._id ? "active" : ""}`}
                onClick={() => openPrivateChat(company)}
              >
                <div className="chat-company-avatar">
                  {company.companyName?.charAt(0)?.toUpperCase() || "C"}
                </div>

                <div className="chat-company-info">
                  <strong>{company.companyName}</strong>
                  <span style={{ display: "flex", alignItems: "center", gap: "6px", color: onlineCompanyIds.includes(String(company._id)) ? "#22c55e" : "#9ca3af", fontSize: "12px" }}>
                    <i style={{ width: 7, height: 7, borderRadius: "50%", background: onlineCompanyIds.includes(String(company._id)) ? "#22c55e" : "#9ca3af", display: "inline-block" }} />
                    {onlineCompanyIds.includes(String(company._id)) ? "Online" : "Offline"}
                  </span>
                  <small style={{ display: "block", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {chatLastMessages[String(company._id)]
                      ? `${chatLastMessages[String(company._id)].senderName}: ${chatLastMessages[String(company._id)].text}`
                      : (company.industry || company.email || "No messages yet")}
                  </small>
                </div>

                {(Number(chatUnreadCounts[String(company._id)]) || 0) > 0 && (
                  <span
                    className="chat-unread-badge"
                    style={{ minWidth: "22px", height: "22px", padding: "0 6px", borderRadius: "999px", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#25d366", color: "#fff", fontSize: "12px", fontWeight: 700, lineHeight: 1 }}
                    aria-label={`${chatUnreadCounts[String(company._id)]} unread messages`}
                  >
                    {chatUnreadCounts[String(company._id)] > 99 ? "99+" : chatUnreadCounts[String(company._id)]}
                  </span>
                )}

                <span className="chat-arrow">›</span>
                <span className="chat-company-quick-actions" onClick={event => event.stopPropagation()}>
                  <button type="button" title={chatPreferences[String(company._id)]?.pinned ? "Unpin chat" : "Pin chat"} onClick={() => updateChatPreference(company._id, { pinned: !chatPreferences[String(company._id)]?.pinned })}>{chatPreferences[String(company._id)]?.pinned ? "📌" : "⌖"}</button>
                  <button type="button" title={showArchivedChats ? "Unarchive chat" : "Archive chat"} onClick={() => updateChatPreference(company._id, { archived: !showArchivedChats })}>{showArchivedChats ? "↩" : "▱"}</button>
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {/* RIGHT SIDE - CHAT WINDOW / STATUS VIEW */}
      <div className="chat-conversation">
        {showStatusPage ? (
          <div className="company-status-page" style={{ width: "100%", height: "100%", minHeight: "70vh", padding: 22, boxSizing: "border-box", overflowY: "auto", color: "var(--text-color, #fff)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 22, flexWrap: "wrap" }}>
              <div>
                <h2 style={{ margin: 0 }}>My Status</h2>
                <p style={{ margin: "6px 0 0", color: "#aaa" }}>Share an update with all companies</p>
              </div>
              <button type="button" className="chat-feature-button" onClick={() => setShowStatusPage(false)}>← Back to Chat</button>
            </div>

            <div style={{ maxWidth: 680, padding: 18, border: "1px solid #49305f", borderRadius: 14, marginBottom: 26, background: "rgba(40, 24, 56, .65)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                <div className="chat-company-avatar">{currentCompany?.companyName?.charAt(0)?.toUpperCase() || "C"}</div>
                <div>
                  <strong>{currentCompany?.companyName || "My Company"}</strong>
                  <div style={{ fontSize: 12, color: "#aaa" }}>Your status · visible to all companies</div>
                </div>
              </div>
              <textarea
                value={newStatusText}
                maxLength={140}
                onChange={e => setNewStatusText(e.target.value)}
                placeholder="What's happening? (max 140 characters)"
                style={{ width: "100%", minHeight: 100, resize: "vertical", boxSizing: "border-box", padding: 12, borderRadius: 10, background: "#1b1225", color: "#fff", border: "1px solid #62417e" }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 10 }}>
                <small style={{ color: "#aaa" }}>{newStatusText.length}/140</small>
                <button type="button" onClick={publishCompanyStatus} disabled={!currentCompany?._id || !newStatusText.trim()} className="chat-feature-active">＋ Post Status</button>
              </div>
            </div>

            {/* LOGGED-IN COMPANY STATUS - ALWAYS ABOVE RECENT COMPANY STATUSES */}
            {(() => {
              const getStatusOwnerId = status => {
                const value = status.companyId?._id || status.companyId || status.company?._id;
                return value == null ? "" : String(value);
              };

              const getStatusOwnerName = status => String(
                status.companyName ||
                status.company?.companyName ||
                status.companyId?.companyName ||
                ""
              ).trim().toLowerCase();

              const currentId = currentCompany?._id == null ? "" : String(currentCompany._id);
              const currentName = String(currentCompany?.companyName || "").trim().toLowerCase();

              const isMyStatus = status => {
                const ownerId = getStatusOwnerId(status);
                const ownerName = getStatusOwnerName(status);
                return (currentId && ownerId === currentId) || (currentName && ownerName === currentName);
              };

              const myStatuses = companyStatuses.filter(isMyStatus);
              const otherStatuses = companyStatuses.filter(status => !isMyStatus(status));

              return (
                <>
                  <h3 style={{ marginBottom: 16 }}>My Recent Status</h3>
                  {myStatuses.length === 0 ? (
                    <div className="chat-empty" style={{ marginBottom: 24 }}>You have not posted a status yet.</div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 14, marginBottom: 26 }}>
                      {myStatuses.map((status, index) => (
                        <article key={status._id || `my-status-${index}`} style={{ padding: 16, border: "1px solid #8b45c7", borderRadius: 14, background: "rgba(75, 35, 105, .35)" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                            <div className="chat-company-avatar">{String(currentCompany?.companyName || "C").charAt(0).toUpperCase()}</div>
                            <div>
                              <strong>{currentCompany?.companyName || "My Company"}</strong>
                              <small style={{ display: "block", color: "#aaa", marginTop: 3 }}>{status.createdAt ? formatRelativeTime(status.createdAt) : "Recently posted"}</small>
                            </div>
                          </div>
                          <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{status.text}</p>
                        </article>
                      ))}
                    </div>
                  )}

                  {/* OTHER COMPANIES' STATUSES */}
                  <h3 style={{ marginBottom: 16 }}>Recent Company Statuses</h3>
                  {otherStatuses.length === 0 ? (
                    <div className="chat-empty">No other company statuses yet.</div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 14 }}>
                      {otherStatuses.map((status, index) => (
                        <article key={status._id || `company-status-${index}`} style={{ padding: 16, border: "1px solid #49305f", borderRadius: 14, background: "rgba(40, 24, 56, .65)" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                            <div className="chat-company-avatar">{String(status.companyName || "C").charAt(0).toUpperCase()}</div>
                            <div>
                              <strong>{status.companyName || "Company"}</strong>
                              <small style={{ display: "block", color: "#aaa", marginTop: 3 }}>{status.createdAt ? formatRelativeTime(status.createdAt) : "Recently posted"}</small>
                            </div>
                          </div>
                          <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{status.text}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        ) : (
        <>
        {!selectedChatCompany ? (
          <div className="chat-welcome">
            <div className="chat-welcome-icon">💬</div>
            <h2>Welcome to Company Chats</h2>
            <p>
              Select a company from the left side to start
              your private conversation.
            </p>
          </div>
        ) : (
          <>
            {/* CHAT HEADER */}
            <div className="chat-header">
            

              <div className="chat-company-avatar">
                {selectedChatCompany.companyName
                  ?.charAt(0)
                  ?.toUpperCase() || "C"}
              </div>

              <div>
                <h3>{selectedChatCompany.companyName}</h3>
                <span>
                  {typingCompanyId === String(selectedChatCompany._id) ? "typing…" : (selectedChatCompany.industry || "Company")}
                </span>
              </div>
            

<div className="chat-call-buttons">

  <button
    type="button"
    onClick={() => startCall("audio")}
    disabled={callStatus !== "idle"}
    title="Audio Call"
  >
    📞
  </button>

  <button
    type="button"
    onClick={() => startCall("video")}
    disabled={callStatus !== "idle"}
    title="Video Call"
  >
    📹
  </button>
  <button
  type="button"
  onClick={() => {
    setShowChatSearch(prev => !prev);
    setChatSearchQuery("");
    setChatSearchFilter("all");
  }}
  title="Search Messages, Images and Files"
  aria-label="Search Messages, Images and Files"
>

    🔍
  </button>

</div>

            </div>

            {showChatSearch && (
  <div
    style={{
      padding: "12px",
      background: "#171020",
      borderBottom: "1px solid #3b2b50",
      display: "flex",
      flexDirection: "column",
      gap: "10px"
    }}
  >
    <div style={{ display: "flex", gap: "8px" }}>
      <input
        type="text"
        placeholder="Search messages, images and files..."
        value={chatSearchQuery}
        onChange={e => setChatSearchQuery(e.target.value)}
        style={{
          flex: 1,
          padding: "10px 12px",
          borderRadius: "8px",
          border: "1px solid #6b3c91",
          background: "#241832",
          color: "#fff",
          outline: "none"
        }}
      />

      <button
        type="button"
        onClick={() => setShowChatSearch(false)}
        style={{
          border: "none",
          borderRadius: "8px",
          padding: "0 14px",
          background: "#9333ea",
          color: "#fff",
          cursor: "pointer"
        }}
      >
        ✕
      </button>
    </div>

    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
      {[
        { label: "All", value: "all" },
        { label: "Messages", value: "messages" },
        { label: "Images", value: "images" },
        { label: "Files", value: "files" }
      ].map(item => (
        <button
          key={item.value}
          type="button"
          onClick={() => setChatSearchFilter(item.value)}
          style={{
            padding: "7px 14px",
            borderRadius: "20px",
            border: "1px solid #9333ea",
            background:
              chatSearchFilter === item.value ? "#9333ea" : "transparent",
            color: "#fff",
            cursor: "pointer"
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
    <div style={{ maxHeight: "250px", overflowY: "auto" }}>
  {chatSearchResults.length === 0 ? (
    <div style={{ color: "#aaa", padding: "12px" }}>
      No results found
    </div>
  ) : (
    chatSearchResults.map(item => (
      <div
        key={item.message._id || item.index}
        onClick={() => {
          document
            .getElementById(
              `chat-message-${item.message._id || item.index}`
            )
            ?.scrollIntoView({
              behavior: "smooth",
              block: "center"
            });
        }}
        style={{
          padding: "10px",
          marginTop: "6px",
          borderRadius: "8px",
          background: "#241832",
          color: "#fff",
          cursor: "pointer"
        }}
      >
        {item.matchedText && <div>💬 {item.matchedText}</div>}

        {item.attachments.map((file, fileIndex) => (
          <div key={file._id || fileIndex}>
            {String(file.mimeType || "").startsWith("image/") ? "🖼️ " : "📎 "}
            {file.originalName || file.filename || "Attachment"}
          </div>
        ))}
      </div>
    ))
  )}
</div>
  </div>
)}

            
{/* MESSAGES */}
<div className="chat-messages">

  {messagesLoading ? (
    <div className="chat-empty">
      Loading messages...
    </div>
  ) : chatMessages.length === 0 ? (
    <div className="chat-empty">
      No messages yet. Start your conversation!
    </div>
  ) : (
    chatMessages.map((msg, index) => {
      const senderId =
        msg.sender?._id || msg.sender;

      const isMine =
        String(senderId) === String(currentCompany._id);

      return (
  <div
    key={msg._id || index}
    id={`chat-message-${msg._id || index}`}
    className={`chat-message-row ${
      isMine ? "my-message-row" : "other-message-row"
    }`}
  >
          <div
            className={`chat-message-bubble ${
              isMine ? "my-message" : "other-message"
            }`}
          >
            {msg.replyTo && !msg.deletedForEveryone && <div className="chat-reply-preview"><strong>↪ Reply</strong><span>{msg.replyTo.message || "Attachment / message"}</span></div>}
            {msg.deletedForEveryone ? <p className="chat-deleted-message">🚫 This message was deleted</p> : (msg.messageType === "call" ? (
              <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: "190px" }}>
                <span style={{ fontSize: "22px" }}>{msg.callStatus === "missed" ? "📵" : (msg.callType === "video" ? "📹" : "📞")}</span>
                <div>
                  <strong style={{ display: "block" }}>
                    {msg.callStatus === "missed" ? `Missed ${msg.callType || "audio"} call` : `${msg.callType === "video" ? "Video" : "Audio"} call`}
                  </strong>
                  {msg.callStatus === "completed" && (
                    <small>Duration {String(Math.floor((msg.callDuration || 0) / 60)).padStart(2, "0")}:{String((msg.callDuration || 0) % 60).padStart(2, "0")}</small>
                  )}
                </div>
              </div>
            ) : (msg.messageType === "voice" ? <strong>🎤 Voice message</strong> : (msg.message && <p>{msg.message}</p>)))}

            {Array.isArray(msg.attachments) &&
              msg.attachments.length > 0 && (
                <div className="chat-message-attachments">
                  {msg.attachments.map((attachment, attachmentIndex) => {
                    const fileUrl = getChatAttachmentUrl(attachment);

                    const isImage = String(attachment.mimeType || "")
                      .startsWith("image/");

                    return (
                      <div
                        className="chat-message-attachment"
                        key={`${attachment.filename || attachment.originalName}-${attachmentIndex}`}
                      >
                        {String(attachment.mimeType || "").startsWith("audio/") ? <audio controls src={fileUrl} className="chat-voice-player" /> : null}
                        {(() => {
                          const downloadKey = `${msg._id || index}-${attachment.filename || attachment.originalName || attachmentIndex}`;
                          const downloadState = attachmentDownloadProgress[downloadKey];
                          return isImage ? (
                            <div className="chat-image-download-wrap">
                              <a
                                href={fileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="chat-image-attachment-link"
                              >
                                <img
                                  src={fileUrl}
                                  alt={attachment.originalName || "Chat attachment"}
                                  className="chat-image-attachment"
                                />
                              </a>
                              {!downloadState?.done && (
                                <button
                                  type="button"
                                  className="chat-download-button chat-image-download-button"
                                  onClick={() => downloadChatAttachment(attachment, downloadKey)}
                                  disabled={Boolean(downloadState?.loading)}
                                  title="Download image"
                                  aria-label="Download image"
                                >
                                  {downloadState?.loading ? (
                                    <span className={`chat-download-ring ${downloadState.progress < 0 ? "indeterminate" : ""}`} style={{ "--download-progress": `${Math.max(0, downloadState.progress)}%` }} />
                                  ) : "⬇"}
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="chat-file-attachment">
                              <span className="chat-file-icon">📄</span>
                              <span className="chat-file-details">
                                <strong>{attachment.originalName || "Download file"}</strong>
                                <small>
                                  {attachment.size
                                    ? `${(attachment.size / (1024 * 1024)).toFixed(2)} MB`
                                    : "Attachment"}
                                </small>
                              </span>
                              {!downloadState?.done && (
                                <button
                                  type="button"
                                  className="chat-download-button"
                                  onClick={() => downloadChatAttachment(attachment, downloadKey)}
                                  disabled={Boolean(downloadState?.loading)}
                                  title="Download file"
                                  aria-label="Download file"
                                >
                                  {downloadState?.loading ? (
                                    <span className={`chat-download-ring ${downloadState.progress < 0 ? "indeterminate" : ""}`} style={{ "--download-progress": `${Math.max(0, downloadState.progress)}%` }} />
                                  ) : "⬇"}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              )}

            {!msg.deletedForEveryone && msg.messageType !== "call" && <div className="chat-message-actions">
              <button type="button" title="Reply" onClick={() => setReplyingTo(msg)}>↩</button>
              {isMine && <button type="button" title="Delete for everyone" onClick={() => deleteMessageForEveryone(msg._id)}>🗑</button>}
              {(["👍", "❤️", "😂", "😮", "🙏"]).map(emoji => <button type="button" key={emoji} title={`React ${emoji}`} onClick={() => reactToMessage(msg._id, emoji)}>{emoji}</button>)}
            </div>}
            {Array.isArray(msg.reactions) && msg.reactions.length > 0 && <div className="chat-message-reactions">{msg.reactions.map((reaction, reactionIndex) => <span key={`${reaction.company}-${reactionIndex}`}>{reaction.emoji}</span>)}</div>}

            {/* MESSAGE TIME AND TICK */}
            <div className="chat-message-meta">
              <small>
                {msg.createdAt
                  ? (msg.messageType === "call"
                    ? formatRelativeTime(msg.createdAt)
                    : new Date(msg.createdAt).toLocaleString())
                  : ""}
              </small>

              {isMine && (
                <span
                  className={`chat-message-tick ${
                    msg.read === true
                      ? "read"
                      : msg.delivered === true
                      ? "delivered"
                      : ""
                  }`}
                  title={
                    msg.read === true
                      ? "Seen"
                      : msg.delivered === true
                      ? "Delivered"
                      : "Sent"
                  }
                >
                  {msg.read === true
                    ? "✓✓"
                    : msg.delivered === true
                    ? "✓✓"
                    : "✓"}
                </span>
              )}
            </div>

          </div>
        </div>
      );
    })
  )}

  <div ref={chatMessagesEndRef} />

</div>


            {/* SELECTED ATTACHMENT PREVIEW */}
{attachmentPreviews.length > 0 && (
  <div className="chat-selected-attachments">
    {attachmentPreviews.map((item, index) => (
      <div className="chat-selected-attachment" key={`${item.file.name}-${index}`}>
        {item.url ? (
          <img
            src={item.url}
            alt={item.file.name}
            className="chat-selected-image"
          />
        ) : (
          <div className="chat-selected-file-icon">📄</div>
        )}

        <div className="chat-selected-file-info">
          <strong title={item.file.name}>{item.file.name}</strong>
          <small>
            {(item.file.size / (1024 * 1024)).toFixed(2)} MB
          </small>
        </div>

        <button
          type="button"
          className="chat-remove-attachment"
          onClick={() => removeChatAttachment(index)}
          title="Remove attachment"
          aria-label={`Remove ${item.file.name}`}
        >
          ×
        </button>
      </div>
    ))}
  </div>
)}

{/* ================= INCOMING CALL POPUP ================= */}
{incomingCall && (
  <div className="call-popup-overlay">
    <div className="call-popup">
      <h2>{incomingCall.callerName || "Company"}</h2>
      <p>Incoming {incomingCall.callType} call...</p>

      <div className="call-popup-actions">
        <button type="button" onClick={acceptIncomingCall}>
          Accept
        </button>

        <button type="button" onClick={rejectIncomingCall}>
          Reject
        </button>
      </div>
    </div>
  </div>
)}

{/* ================= ACTIVE CALL SCREEN ================= */}
{callStatus !== "idle" && (
  <div className="active-call-panel">
    <h3>
      {callStatus === "calling"
        ? "Calling..."
        : callStatus === "connecting"
        ? "Connecting..."
        : "Call Connected"}
    </h3>

    <p>
      {callType === "video" ? "Video Call" : "Audio Call"}
    </p>

    {callStatus === "connected" && (
      <p>
        {String(Math.floor(callDuration / 60)).padStart(2, "0")}:
        {String(callDuration % 60).padStart(2, "0")}
      </p>
    )}

    <audio ref={remoteAudioRef} autoPlay />

    {callType === "video" && (
      <div className="call-video-container">
        <video ref={remoteVideoRef} autoPlay playsInline />

        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
        />
      </div>
    )}

    <div className="active-call-actions">
      <button type="button" onClick={toggleMute}>
        {isMuted ? "Unmute" : "Mute"}
      </button>

      {callType === "video" && (
        <button type="button" onClick={toggleCamera}>
          {isCameraOff ? "Camera On" : "Camera Off"}
        </button>
      )}

      <button type="button" onClick={endCall}>
        End Call
      </button>
    </div>
  </div>
)}


 
{/* MESSAGE INPUT */}
{typingCompanyId === String(selectedChatCompany?._id || "") && <div className="chat-typing-indicator">{selectedChatCompany?.companyName || "Company"} is typing…</div>}
{replyingTo && <div className="chat-replying-bar"><span>Replying to: {replyingTo.message || "Attachment"}</span><button type="button" onClick={() => setReplyingTo(null)}>×</button></div>}
<form
  className="chat-input-area"
  onSubmit={sendChatMessage}
>
  <input ref={imageAttachmentInputRef} type="file" accept="image/*" multiple hidden onChange={handleChatAttachmentChange} />
  <input ref={attachmentInputRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,image/*" multiple hidden onChange={handleChatAttachmentChange} />
  <div style={{ position: "relative", flexShrink: 0 }}>
    <button type="button" title="Attach image or file" aria-label="Attach image or file" disabled={sendingMessage} onClick={() => setShowAttachmentMenu(value => !value)} style={{ width: 38, height: 38, borderRadius: "50%", border: "none", background: "#9333ea", color: "white", fontSize: 26, lineHeight: 1, cursor: "pointer" }}>+</button>
    {showAttachmentMenu && <div style={{ position: "absolute", left: 0, bottom: "calc(100% + 8px)", zIndex: 1000, minWidth: 130, padding: 6, borderRadius: 8, background: "#21152f", border: "1px solid #9333ea", boxShadow: "0 6px 18px rgba(0,0,0,.3)" }}>
      <button type="button" onClick={() => { setShowAttachmentMenu(false); imageAttachmentInputRef.current?.click(); }} style={{ display: "block", width: "100%", padding: 9, border: 0, borderRadius: 5, background: "transparent", color: "white", textAlign: "left", cursor: "pointer" }}>🖼️ Image</button>
      <button type="button" onClick={() => { setShowAttachmentMenu(false); attachmentInputRef.current?.click(); }} style={{ display: "block", width: "100%", padding: 9, border: 0, borderRadius: 5, background: "transparent", color: "white", textAlign: "left", cursor: "pointer" }}>📎 File</button>
    </div>}
  </div>
  <input
    type="text"
    placeholder="Type your message..."
    value={chatText}
    onChange={e => handleChatTyping(e.target.value)}
    onPaste={handleChatPaste}
    maxLength={5000}
  />

  <button type="button" className="chat-voice-record-button" onClick={recordingVoice ? stopVoiceRecording : startVoiceRecording} disabled={sendingMessage} title={recordingVoice ? "Stop and send voice message" : "Record voice message"}>{recordingVoice ? "■" : "🎙️"}</button>
  <button
    type="submit"
    disabled={
      (!chatText.trim() && selectedAttachments.length === 0) ||
      sendingMessage
    }
  >
    {sendingMessage ? "Sending..." : "➤ Send"}
  </button>
</form>
 </>
        )}
        </>
        )}
      </div> {/* chat-conversation */}

    </div> {/* chat-layout */}
  </section>
)} 


            {/* INDUSTRY ANALYTICS PAGE */}
            {activeMenu === "industry-dashboard" && (
              <section className="industry-dashboard">
                <h2>📊 Industry Analytics</h2>

                <div className="stats-grid">
                  {industryEntries.map(([name, count]) => (
                    <div
                      className="stats-card"
                      key={name}
                      onClick={() => openIndustry(name)}
                    >
                      <div className="stats-icon">🏢</div>
                      <h3>{name}</h3>
                      <h1>{count}</h1>
                      <p>{getPercentage(count)}% of companies</p>
                    </div>
                  ))}
                </div>

                {!industryEntries.length && <p>No industries available.</p>}
              </section>
            )}

            {/* INDUSTRY CARDS PAGE */}
            {activeMenu === "industry-cards" && (
              <section>
                <div className="single-page-heading">
                  <h2>🗂️ Industry Cards</h2>
                  <button
                    className="industry-add-btn"
                    onClick={() => openIndustryEditor("add")}
                  >
                    + Add Industry
                  </button>
                </div>

                <div className="industry-management-tools">
                  <input
                    type="text"
                    placeholder="Search industry..."
                    value={industryCardSearch}
                    onChange={e => setIndustryCardSearch(e.target.value)}
                  />

                  <select
                    value={industryFilter}
                    onChange={e => setIndustryFilter(e.target.value)}
                  >
                    <option value="">All Industries</option>
                    {industryOptions.map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </div>

                <div className="industry-cards-grid">
                  {pageIndustries.map(([name, count]) => (
                    <div className="industry-card" key={name}>
                      <div
                        className="industry-card-content"
                        onClick={() => openIndustry(name)}
                      >
                        <h3>{name}</h3>
                        <h1>{count}</h1>
                        <p>Companies</p>
                      </div>

                      <div className="industry-action-buttons">
                        <button onClick={() => openIndustryEditor("edit", name)}>
                          ✏️ Edit
                        </button>
                        <button onClick={() => deleteIndustry(name)}>
                          🗑️ Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <Pager
                  page={industryPage}
                  totalPages={industryTotalPages}
                  onChange={setIndustryPage}
                />
              </section>
            )}

            {/* COMPANY MAP PAGE */}
            {activeMenu === "company-map" && (
              <section>
                <div className="single-page-heading">
                  <h2>📍 Company Map</h2>
                </div>

                <div className="stats-grid">
                  {companies.map(company => (
                    <div className="stats-card" key={company._id}>
                      <div className="stats-icon">📍</div>
                      <h3>
                        <button
                          type="button"
                          className="company-name-link"
                          onClick={() => {
                            setSelectedCompany(company);
                            setShowSelectedCompanyDetails(true);
                          }}
                        >
                          {company.companyName}
                        </button>
                      </h3>
                      <p>{company.address || "Address not available"}</p>
                      <p>{company.industry}</p>
                    </div>
                  ))}
                </div>

                {!companies.length && <p>No company records available.</p>}
              </section>
            )}

            {/* RECENT ACTIVITY PAGE */}
            {activeMenu === "recent-activity" && (
              <section>
                <div className="single-page-heading">
                  <h2>📋 Recent Activity</h2>
                </div>

                <div className="activity-list">
                  {activities.map(activity => (
                    <div className="activity-card" key={activity.id}>
                      <h3>{activity.action}</h3>
                      <p>{activity.companyName}</p>
                      <small>{activity.date}</small>
                    </div>
                  ))}

                  {!activities.length && <p>No recent activities available.</p>}
                </div>
              </section>
            )}

            {/* REPORTS PAGE */}
            {activeMenu === "reports" && (
              <section>
                <div className="single-page-heading">
                  <h2>📑 Company Reports</h2>
                </div>

                <div className="stats-card">
                  <h3>Total Companies</h3>
                  <h1>{companies.length}</h1>
                  <button className="add-company-btn" onClick={downloadReport}>
                    ⬇ Download CSV Report
                  </button>
                </div>
              </section>
            )}

            {/* SETTINGS PAGE */}
            {activeMenu === "settings" && (
              <section>
                <div className="single-page-heading">
                  <h2>⚙️ Settings</h2>
                </div>

                <div className="stats-card">
                  <h3>Company Account</h3>
                  <p>Company Name: {currentCompany.companyName}</p>
                  <p>Email: {currentCompany.email}</p>
                  <p>Total Companies: {companies.length}</p>

                  <button className="logout-btn" onClick={handleCompanyLogout}>
                    ↪ Logout
                  </button>
                </div>

                <div className="stats-card">
                  <h3>Column Order</h3>
                  <p>Drag and drop company table columns to change their order.</p>

                  <div className="column-order-list">
                    {columnOrder.map((key, index) => (
                      <div key={key} className="column-order-item">
                        <span>{index + 1}.</span>
                        <strong>{getColumnLabel(key)}</strong>
                      </div>
                    ))}
                  </div>

                  {columnOrderSaving && <p>Saving column order...</p>}
                </div>
              </section>
            )}

            {/* COMPANY ADD / EDIT MODAL */}
            {showForm && (
              <div className="purple-modal-overlay" onClick={() => setShowForm(false)}>
                <div
                  className="purple-modal purple-form-modal"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="purple-close"
                    onClick={() => setShowForm(false)}
                  >
                    ×
                  </button>

                  <h2>{editId ? "✏️ Edit Company" : "➕ Add New Company"}</h2>
                  <p>Enter company details below.</p>

                  <form className="form-container" onSubmit={submitCompany}>
                    <input
                      name="companyName"
                      value={formData.companyName}
                      onChange={handleChange}
                      placeholder="Company Name"
                      required
                    />
                    <input
                      name="email"
                      type="email"
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="Email Address"
                      required
                    />
                    <input
                      name="phone"
                      type="tel"
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="10 Digit Phone Number"
                      required
                    />
                    <input
                      name="password"
                      type="password"
                      value={formData.password}
                      onChange={handleChange}
                      placeholder="Password"
                      required={!editId}
                    />
                    <input
                      name="address"
                      value={formData.address}
                      onChange={handleChange}
                      placeholder="Company Address"
                      required
                    />

                    <select
                      name="industry"
                      value={formData.industry}
                      onChange={handleChange}
                      required
                    >
                      <option value="">Select Industry</option>
                      {industryOptions.map(name => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>

                    <button
                      type="submit"
                      className="industry-add-btn"
                      disabled={saving}
                    >
                      {saving ? "Saving..." : editId ? "Update Company" : "Save Company"}
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* RENAME COLUMN POPUP */}
            {renameColumn.open && (
              <div
                className="purple-modal-overlay"
                onClick={() => setRenameColumn({ open: false, key: "", name: "" })}
              >
                <div
                  className="purple-modal column-action-modal"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="purple-close"
                    onClick={() => setRenameColumn({ open: false, key: "", name: "" })}
                  >
                    ×
                  </button>

                  <h2>✏️ Rename Column</h2>
                  <p> Write new Column Name</p>

                  <form onSubmit={saveColumnRename}>
                    <input
                      type="text"
                      maxLength={40}
                      autoFocus
                      value={renameColumn.name}
                      onChange={e =>
                        setRenameColumn(p => ({ ...p, name: e.target.value }))
                      }
                      placeholder="Enter new column name"
                      required
                    />

                    <div className="column-modal-actions">
                      <button
                        type="button"
                        className="column-cancel-btn"
                        onClick={() => setRenameColumn({ open: false, key: "", name: "" })}
                      >
                        Cancel
                      </button>

                      <button type="submit" className="column-save-btn">
                        Save Changes
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* DELETE COLUMN CONFIRMATION */}
            {deleteColumn.open && (
              <div
                className="purple-modal-overlay"
                onClick={() => setDeleteColumn({ open: false, key: "" })}
              >
                <div
                  className="purple-modal column-action-modal"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="purple-close"
                    onClick={() => setDeleteColumn({ open: false, key: "" })}
                  >
                    ×
                  </button>

                  <h2>🗑️ Delete Column?</h2>

                  <p>
                    શું તમે "{getColumnLabel(deleteColumn.key)}"“Do you want to delete this column from your account?”
                  </p>

                  <p>
                    “This column will be removed only from your account. The company’s original data will not be deleted.”
                  </p>

                  <div className="column-modal-actions">
                    <button
                      type="button"
                      className="column-cancel-btn"
                      onClick={() => setDeleteColumn({ open: false, key: "" })}
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      className="column-confirm-delete-btn"
                      onClick={confirmDeleteColumn}
                    >
                      OK, Delete
                    </button>
                  </div>
                </div>
              </div>
            )}


{/* RESTORE DELETED COLUMNS POPUP */}
{showRestoreColumns && (
  <div
    className="purple-modal-overlay"
    onClick={() => setShowRestoreColumns(false)}
  >
    <div
      className="purple-modal restore-columns-modal"
      onClick={e => e.stopPropagation()}
      style={{ maxWidth: "480px" }}
    >
      <button
        type="button"
        className="purple-close"
        onClick={() => setShowRestoreColumns(false)}
      >
        ×
      </button>

      <h2>♻️ Restore Deleted Columns</h2>
      <p>Select the columns you want to restore.</p>

      <div className="restore-column-list">
        {deletedColumns.length > 0 ? (
          deletedColumns.map(key => (
            <label key={key} className="restore-column-item">
              <input
                type="checkbox"
                checked={selectedRestoreColumns.includes(key)}
                onChange={e => {
                  if (e.target.checked) {
                    setSelectedRestoreColumns(prev =>
                      prev.includes(key) ? prev : [...prev, key]
                    );
                  } else {
                    setSelectedRestoreColumns(prev =>
                      prev.filter(item => item !== key)
                    );
                  }
                }}
              />
              <span>{getColumnLabel(key)}</span>
            </label>
          ))
        ) : (
          <p>No deleted columns available.</p>
        )}
      </div>

      <div className="restore-popup-actions">
        <button
          type="button"
          onClick={() => setShowRestoreColumns(false)}
        >
          Cancel
        </button>

        <button
          type="button"
          disabled={
            selectedRestoreColumns.length === 0 ||
            restoringColumns
          }
          onClick={restoreSelectedColumns}
        >
          {restoringColumns ? "Restoring..." : "Submit"}
        </button>
      </div>
    </div>
  </div>
)}


            {/* ADD / EDIT INDUSTRY MODAL */}
            {industryEditor.open && (
              <div
                className="purple-modal-overlay"
                onClick={() => setIndustryEditor(p => ({ ...p, open: false }))}
              >
                <div
                  className="purple-modal purple-form-modal"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="purple-close"
                    onClick={() => setIndustryEditor(p => ({ ...p, open: false }))}
                  >
                    ×
                  </button>

                  <h2>{industryEditor.mode === "add" ? "➕ Add Industry" : "✏️ Edit Industry"}</h2>

                  <form className="form-container" onSubmit={saveIndustry}>
                    <input
                      value={industryEditor.name}
                      onChange={e =>
                        setIndustryEditor(p => ({ ...p, name: e.target.value }))
                      }
                      placeholder="Industry Name"
                      required
                    />

                    <button
                      type="submit"
                      className="industry-add-btn"
                      disabled={industrySaving}
                    >
                      {industrySaving ? "Saving..." : "Save Industry"}
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* INDUSTRY COMPANY DETAILS MODAL */}
            {industryModal && (
              <div className="purple-modal-overlay" onClick={() => setIndustryModal(false)}>
                <div className="purple-modal" onClick={e => e.stopPropagation()}>
                  <button
                    type="button"
                    className="purple-close"
                    onClick={() => setIndustryModal(false)}
                  >
                    ×
                  </button>

                  <h2>🏢 {selectedIndustry} Companies</h2>
                  <p>{selectedCompanies.length} companies in this industry</p>

                  <input
                    className="industry-search-input"
                    value={industrySearch}
                    onChange={e => {
                      setIndustrySearch(e.target.value);
                      setDetailPage(1);
                    }}
                    placeholder="Search companies..."
                  />

                  <div className="modal-table-wrapper">
                    <table>
                      <thead>
                        <tr>
                          {["companyName", "email", "phone", "address"].map(key => (
                            <th key={key} onClick={() => sortDetails(key)}>
                              {getColumnLabel(key)}
                              {industrySort.key === key
                                ? industrySort.direction === "asc" ? " ▲" : " ▼"
                                : ""}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {detailCompanies.length ? (
                          detailCompanies.map(company => (
                            <tr key={company._id}>
                              <td>{company.companyName || "-"}</td>
                              <td>{company.email || "-"}</td>
                              <td>{company.phone || "-"}</td>
                              <td>{company.address || "-"}</td>
                            </tr>
                          ))
                        ) : (
                          <tr><td colSpan={4}>No companies found.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <Pager
                    page={detailPage}
                    totalPages={detailTotalPages}
                    onChange={setDetailPage}
                  />
                </div>
              </div>
            )}

            {/* COMPANY FULL DETAILS POPUP */}
            {showCompanyDetails && (
              <div
                className="purple-modal-overlay company-details-overlay"
                onClick={() => setShowCompanyDetails(false)}
              >
                <div
                  className="purple-modal company-details-modal"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="purple-close"
                    onClick={() => setShowCompanyDetails(false)}
                  >
                    ×
                  </button>

                  <div className="company-details-header">
                    <div className="company-details-icon">🏢</div>
                    <h2>{currentCompany.companyName}</h2>
                    <p>Company Profile & Full Details</p>
                    <span className="company-details-badge">✦ Registered Company</span>
                  </div>

                  <div className="company-details-grid">
                    <div className="company-detail-item">
                      <span>🏢</span>
                      <div><small>Company Name</small><strong>{currentCompany.companyName || "-"}</strong></div>
                    </div>

                    <div className="company-detail-item">
                      <span>📧</span>
                      <div><small>Email Address</small><strong>{currentCompany.email || "-"}</strong></div>
                    </div>

                    <div className="company-detail-item">
                      <span>📞</span>
                      <div><small>Phone Number</small><strong>{currentCompany.phone || "-"}</strong></div>
                    </div>

                    <div className="company-detail-item">
                      <span>📍</span>
                      <div><small>Company Address</small><strong>{currentCompany.address || "-"}</strong></div>
                    </div>

                    <div className="company-detail-item">
                      <span>💼</span>
                      <div><small>Industry</small><strong>{currentCompany.industry || "-"}</strong></div>
                    </div>

                    <div className="company-detail-item">
                      <span>🆔</span>
                      <div><small>Company ID</small><strong>{currentCompany._id || "-"}</strong></div>
                    </div>

                    {currentCompany.website && (
                      <div className="company-detail-item">
                        <span>🌐</span>
                        <div><small>Website</small><strong>{currentCompany.website}</strong></div>
                      </div>
                    )}

                    {currentCompany.contactPerson && (
                      <div className="company-detail-item">
                        <span>👤</span>
                        <div><small>Contact Person</small><strong>{currentCompany.contactPerson}</strong></div>
                      </div>
                    )}
                  </div>

                  <button
                    className="company-details-close-btn"
                    onClick={() => setShowCompanyDetails(false)}
                  >
                    Close Profile
                  </button>
                </div>
              </div>
            )}

            {/* SELECTED COMPANY DETAILS POPUP */}
            {showSelectedCompanyDetails && selectedCompany && (
              <div
                className="company-details-overlay"
                onClick={() => setShowSelectedCompanyDetails(false)}
              >
                <div
                  className="company-details-modal"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="purple-close"
                    onClick={() => setShowSelectedCompanyDetails(false)}
                  >
                    ×
                  </button>

                  <h2>🏢 Company Details</h2>

                  <div className="company-details-grid">
                    <div className="company-detail-item">
                      <strong>Company Name</strong>
                      <p>{selectedCompany.companyName || "-"}</p>
                    </div>

                    <div className="company-detail-item">
                      <strong>Email</strong>
                      <p>{selectedCompany.email || "-"}</p>
                    </div>

                    <div className="company-detail-item">
                      <strong>Phone</strong>
                      <p>{selectedCompany.phone || "-"}</p>
                    </div>

                    <div className="company-detail-item">
                      <strong>Address</strong>
                      <p>{selectedCompany.address || "-"}</p>
                    </div>

                    <div className="company-detail-item">
                      <strong>Industry</strong>
                      <p>{selectedCompany.industry || "-"}</p>
                    </div>

                    <div className="company-detail-item">
                      <strong>Company ID</strong>
                      <p>{selectedCompany._id || "-"}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* NOTIFICATION POPUP */}
            {popup.show && (
              <div className={`company-popup ${popup.type || "success"}`} role="alert">
                <div>
                  <strong>{popup.title}</strong>
                  <p>{popup.message}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setPopup(p => ({ ...p, show: false }))}
                  aria-label="Close notification"
                >
                  ×
                </button>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}








