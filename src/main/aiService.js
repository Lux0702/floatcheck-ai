const { GoogleGenAI } = require('@google/genai');

function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

function buildPrompts({ mode, text, hasImage, answerKey, targetLang, explainStyle, followUp, previousResult }) {
  const lang = targetLang || 'Tiếng Việt';
  const conciseRule =
    explainStyle === 'detailed'
      ? `Giải thích rõ ràng, có ví dụ minh họa nếu cần bằng ${lang}.`
      : `Giải thích thật NGẮN GỌN, súc tích, đi thẳng vào trọng tâm bằng ${lang}.`;

  let systemPrompt = `Bạn là FloatCheck AI — trợ lý học thuật thông minh hỗ trợ dịch thuật, kiểm tra ngữ pháp (đặc biệt Tiếng Anh & Tiếng Trung), và chấm đáp án nhanh.\nLuôn trình bày rõ ràng bằng Markdown (dùng bảng, in đậm, biểu tượng Unicode ✅/❌/✓/✗). KHÔNG dùng ký hiệu LaTeX như $\\checkmark$ hay $\\times$. ${conciseRule}`;

  let userPrompt = '';

  if (mode === 'translate') {
    userPrompt = [
      `Hãy DỊCH nội dung sau sang ${lang} (nếu nội dung đã là ${lang}, hãy dịch sang Tiếng Anh tự nhiên).`,
      `- Nếu là Tiếng Trung: kèm theo Pinyin cho các từ/câu quan trọng.`,
      `- Nếu có thuật ngữ hoặc cụm từ hay, liệt kê ngắn gọn 2-4 từ vựng chính bên dưới.`,
      text ? `\nNội dung văn bản:\n"""\n${text}\n"""` : '',
      hasImage ? `\n(Hãy đọc và dịch toàn bộ nội dung chính trong hình ảnh đính kèm.)` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } else if (mode === 'grammar') {
    userPrompt = [
      `Hãy KIỂM TRA NGỮ PHÁP & CÁCH DIỄN ĐẠT (Tiếng Anh / Tiếng Trung / ngoại ngữ) cho nội dung sau:`,
      `1. **Đánh giá nhanh**: ✅ Đúng ngữ pháp / ⚠️ Tạm ổn nhưng chưa tự nhiên / ❌ Có lỗi ngữ pháp.`,
      `2. **Câu đã sửa chuẩn** (nếu là Tiếng Trung, kèm Pinyin).`,
      `3. **Lỗi sai & Giải thích ngắn**: chỉ ra cụ thể từng lỗi và cách sửa.`,
      `4. **Gợi ý cách diễn đạt tự nhiên hơn** (nếu có).`,
      text ? `\nCâu/đoạn văn cần kiểm tra:\n"""\n${text}\n"""` : '',
      hasImage ? `\n(Hãy đọc câu văn/bài viết trong hình ảnh đính kèm để kiểm tra ngữ pháp.)` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } else if (mode === 'check_ai') {
    userPrompt = [
      `CHẾ ĐỘ 1: TRA ĐÁP ÁN BẰNG AI (Học thuật).`,
      `Hãy kiểm tra các câu hỏi / bài tập trong nội dung/ảnh màn hình hiện tại:`,
      `- Nếu thấy người dùng đã chọn hoặc điền đáp án trên trang, hãy xác định bài làm của họ và chấm Đúng (✅) / Sai (❌).`,
      `- Nếu chưa có bài làm, hãy đưa ra đáp án đúng.`,
      `- Trình bày dạng bảng ngắn gọn nếu có nhiều câu: \`Câu | Bạn làm | Đáp án đúng | KQ | Giải thích ngắn\`.`,
      `- ${conciseRule}`,
      text ? `\nNội dung văn bản:\n"""\n${text}\n"""` : '',
      hasImage ? `\n(Hãy quan sát kỹ ảnh chụp màn hình bài làm đính kèm.)` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } else if (mode === 'check_key') {
    const keyText = answerKey && answerKey.text ? answerKey.text.trim() : '';
    const hasKeyImage = Boolean(answerKey && answerKey.imageDataUrl);
    userPrompt = [
      `CHẾ ĐỘ 2: SO SÁNH & CHẤM NHANH THEO ĐÁP ÁN NGƯỜI DÙNG ĐÃ GỬI.`,
      `Ưu tiên tuyệt đối dùng "ĐÁP ÁN CHUẨN" dưới đây làm chuẩn chấm điểm.`,
      keyText ? `\n--- ĐÁP ÁN CHUẨN (VĂN BẢN) ---\n${keyText}\n--- HẾT ĐÁP ÁN CHUẨN ---` : '',
      hasKeyImage ? `\n(Ảnh đầu tiên đính kèm là ẢNH ĐÁP ÁN CHUẨN do người dùng gửi.)` : '',
      `\nNhiệm vụ của bạn:`,
      `1. Quét bài làm của người dùng trên trang/văn bản hiện tại (ảnh ${hasKeyImage ? 'thứ hai' : 'đính kèm'} hoặc văn bản bên dưới).`,
      `2. Tổng kết nhanh điểm số ở dòng đầu tiên: **Kết quả: X/Y câu đúng**.`,
      `3. Lập bảng so sánh nhanh: \`Câu | Bạn làm | Đáp án chuẩn | KQ | Giải thích ngắn\`.`,
      `4. Với câu sai (❌), giải thích thật ngắn gọn lý do vì sao đáp án chuẩn đúng.`,
      text ? `\n--- BÀI LÀM HIỆN TẠI (VĂN BẢN) ---\n${text}\n--- HẾT BÀI LÀM ---` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } else if (mode === 'followup') {
    userPrompt = [
      previousResult ? `Kết quả phân tích trước đó:\n"""\n${previousResult}\n"""\n` : '',
      `Câu hỏi tiếp theo của người dùng: ${followUp || text}`,
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    userPrompt = text || 'Hãy phân tích nội dung trong hình ảnh đính kèm.';
  }

  return { systemPrompt, userPrompt };
}

const GEMINI_FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-3.5-flash-lite'];
const GEMINI_TIMEOUT_MS = 20000;
const OPENAI_TIMEOUT_MS = 30000;

function isRetryableModelError(err) {
  const status = err?.status || err?.code;
  if (status === 503 || status === 429 || status === 404 || status === 504) return true;
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.name === 'TimeoutError' ||
    err?.name === 'AbortError' ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('not found') ||
    msg.includes('404')
  );
}

async function generateWithGeminiModel(client, { model, systemPrompt, userPrompt, images, timeoutMs }) {
  const parts = [{ text: userPrompt }];
  for (const img of images) {
    const parsed = parseDataUrl(img);
    if (parsed) {
      parts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.base64,
        },
      });
    }
  }

  const response = await client.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction: systemPrompt,
      abortSignal: AbortSignal.timeout(timeoutMs),
    },
  });

  if (response && response.text) {
    return response.text;
  }
  throw new Error('Gemini không trả về nội dung.');
}

async function callGemini({ apiKey, model, systemPrompt, userPrompt, images }) {
  if (!apiKey) {
    throw new Error('Chưa nhập Gemini API Key. Hãy mở tab Cài đặt để dán API Key (lấy miễn phí tại aistudio.google.com).');
  }

  const client = new GoogleGenAI({ apiKey });
  const primaryModel = model || 'gemini-2.5-flash';
  const candidates = [primaryModel, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== primaryModel)];

  let lastErr = null;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    // Give the primary model a shorter timeout if we have fallbacks ready, so overloaded models don't stall the UI
    const timeoutMs = i === 0 && candidates.length > 1 ? 12000 : GEMINI_TIMEOUT_MS;
    try {
      return await generateWithGeminiModel(client, {
        model: candidate,
        systemPrompt,
        userPrompt,
        images,
        timeoutMs,
      });
    } catch (err) {
      lastErr = err;
      if (!isRetryableModelError(err) || i === candidates.length - 1) {
        break;
      }
    }
  }

  const detail = lastErr?.name === 'TimeoutError' || lastErr?.name === 'AbortError'
    ? 'Hết thời gian chờ phản hồi từ Gemini (quá tải hoặc mạng chậm). Vui lòng thử lại hoặc đổi model khác.'
    : lastErr?.message || 'Không rõ lỗi';
  throw new Error(`Lỗi Gemini API: ${detail}`);
}

async function callOpenAICompatible({ baseUrl, apiKey, model, systemPrompt, userPrompt, images }) {
  if (!apiKey) {
    throw new Error('Chưa nhập API Key trong tab Cài đặt.');
  }
  const cleanBase = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const content = [{ type: 'text', text: userPrompt }];

  for (const img of images) {
    if (img && img.startsWith('data:image/')) {
      content.push({
        type: 'image_url',
        image_url: { url: img },
      });
    }
  }

  const res = await fetch(`${cleanBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content },
      ],
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Lỗi API (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const output = data?.choices?.[0]?.message?.content;
  if (!output) {
    throw new Error('AI không trả về nội dung.');
  }
  return output;
}

async function runAI(config, payload) {
  const { mode, text, imageDataUrl, followUp, previousResult } = payload;

  if (mode === 'check_key') {
    const hasKeyText = Boolean(config.answerKey?.text?.trim());
    const hasKeyImg = Boolean(config.answerKey?.imageDataUrl);
    if (!hasKeyText && !hasKeyImg) {
      throw new Error(
        'Bạn chưa gửi Đáp án chuẩn! Hãy vào tab "Đáp án" để dán hoặc chụp ảnh đáp án trước, sau đó quét lại trang nhé.'
      );
    }
  }

  const images = [];
  if (mode === 'check_key' && config.answerKey?.imageDataUrl) {
    images.push(config.answerKey.imageDataUrl);
  }
  if (imageDataUrl) {
    images.push(imageDataUrl);
  }

  const { systemPrompt, userPrompt } = buildPrompts({
    mode,
    text,
    hasImage: Boolean(imageDataUrl),
    answerKey: config.answerKey,
    targetLang: config.targetLang,
    explainStyle: config.explainStyle,
    followUp,
    previousResult,
  });

  const provider = config.provider || 'gemini';
  if (provider === 'gemini') {
    return callGemini({
      apiKey: config.geminiApiKey,
      model: config.geminiModel || 'gemini-2.5-flash',
      systemPrompt,
      userPrompt,
      images,
    });
  } else if (provider === 'openai') {
    return callOpenAICompatible({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: config.openaiApiKey,
      model: config.openaiModel || 'gpt-4o-mini',
      systemPrompt,
      userPrompt,
      images,
    });
  } else {
    return callOpenAICompatible({
      baseUrl: config.customBaseUrl,
      apiKey: config.customApiKey,
      model: config.customModel,
      systemPrompt,
      userPrompt,
      images,
    });
  }
}

async function testConnection(config) {
  const result = await runAI(config, {
    mode: 'followup',
    followUp: 'Trả lời ngắn gọn 1 câu: "Kết nối thành công!"',
  });
  return result;
}

module.exports = {
  runAI,
  testConnection,
};
