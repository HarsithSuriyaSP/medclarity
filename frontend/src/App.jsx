import { useState } from "react";

const API = "http://localhost:8000/api";

function App() {
  const [activeTab, setActiveTab] = useState("analyze");
  const [file, setFile] = useState(null);
  const [textInput, setTextInput] = useState("");
  const [language, setLanguage] = useState("English");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [diet, setDiet] = useState(null);
  const [dietLoading, setDietLoading] = useState(false);
  const [dietError, setDietError] = useState("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const [symptom, setSymptom] = useState("");
  const [severity, setSeverity] = useState("3");
  const [mood, setMood] = useState("");
  const [symptomNotes, setSymptomNotes] = useState("");
  const [symptomSaved, setSymptomSaved] = useState(false);
  const [symptomSaving, setSymptomSaving] = useState(false);
  const [symptomError, setSymptomError] = useState("");
  const [sideEffectResult, setSideEffectResult] = useState(null);
  const [sideEffectLoading, setSideEffectLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setResult(null);
    if (!file && !textInput.trim()) {
      setError("Please upload an image or paste prescription/lab report text.");
      return;
    }
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("language", language);
      if (textInput.trim()) formData.append("text_input", textInput.trim());
      if (file) formData.append("file", file);
      const response = await fetch(`${API}/analyze`, { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Something went wrong.");
      setResult(data.analysis);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generateDiet = async () => {
    setDietError("");
    setDiet(null);
    setDietLoading(true);
    try {
      const response = await fetch(`${API}/diet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not create a meal suggestion.");
      setDiet(data);
    } catch (err) {
      setDietError(err.message);
    } finally {
      setDietLoading(false);
    }
  };

  const sendQuestion = async (e) => {
    e.preventDefault();
    const asked = question.trim();
    if (!asked || chatLoading) return;
    setQuestion("");
    setChatError("");
    setMessages((current) => [...current, { role: "user", text: asked }]);
    setChatLoading(true);
    try {
      const response = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: asked, language }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not get an answer.");
      setMessages((current) => [...current, { role: "assistant", text: data.answer }]);
    } catch (err) {
      setChatError(err.message);
    } finally {
      setChatLoading(false);
    }
  };

  const saveSymptom = async (e) => {
    e.preventDefault();
    setSymptomError("");
    setSymptomSaved(false);
    setSideEffectResult(null);
    setSymptomSaving(true);
    try {
      const response = await fetch(`${API}/symptoms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symptom, severity: Number(severity), mood, notes: symptomNotes }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not save your check-in.");
      setSymptomSaved(true);
    } catch (err) {
      setSymptomError(err.message);
    } finally {
      setSymptomSaving(false);
    }
  };

  const checkSideEffects = async () => {
    setSymptomError("");
    setSideEffectResult(null);
    setSideEffectLoading(true);
    try {
      if (symptom.trim()) {
        const saveResponse = await fetch(`${API}/symptoms`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symptom, severity: Number(severity), mood, notes: symptomNotes }),
        });
        const saved = await saveResponse.json();
        if (!saveResponse.ok) throw new Error(saved.detail || "Could not save your check-in.");
        setSymptomSaved(true);
      }
      const response = await fetch(`${API}/check-side-effects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not check your symptoms.");
      setSideEffectResult(data);
    } catch (err) {
      setSymptomError(err.message);
    } finally {
      setSideEffectLoading(false);
    }
  };

  const inputClasses = "w-full border border-slate-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500";
  const tabs = [
    { id: "analyze", label: "Understand a Document" },
    { id: "diet", label: "Daily Diet Plan" },
    { id: "chat", label: "Ask MedClarity" },
    { id: "symptoms", label: "Symptom & Check-In" },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        <header className="text-center mb-6">
          <h1 className="text-3xl font-bold text-teal-700">MedClarity</h1>
          <p className="text-slate-600 mt-1">Your personalized companion for understanding medicines</p>
        </header>

        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-4 mb-6 text-sm">
          <strong>Medical Disclaimer:</strong> MedClarity is an informational aid only and is <strong>not</strong> a substitute for professional medical advice, diagnosis, or treatment. Always consult your doctor or pharmacist before making any changes to your medication.
        </div>

        <div className="flex flex-col sm:flex-row gap-2 border-b border-slate-200 mb-6" role="tablist" aria-label="MedClarity features">
          {tabs.map((tab) => (
            <button key={tab.id} role="tab" aria-selected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-3 text-sm font-semibold rounded-t-lg border-b-2 transition ${activeTab === tab.id ? "border-teal-600 text-teal-800 bg-white" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
              {tab.label}
            </button>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6">
          <label className="block text-sm font-semibold text-slate-700 mb-1" htmlFor="language">Preferred Language</label>
          <select id="language" value={language} onChange={(e) => setLanguage(e.target.value)} className="w-full sm:w-64 border border-slate-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500">
            <option value="English">English</option>
            <option value="Tamil">Tamil (தமிழ்)</option>
            <option value="Hindi">Hindi (हिन्दी)</option>
          </select>
        </div>

        {activeTab === "analyze" && <>
          <form onSubmit={handleSubmit} className="bg-white shadow-sm border border-slate-200 rounded-xl p-6 mb-8 space-y-5">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Upload Prescription or Lab Report Image (Optional if pasting text)</label>
              <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files[0] || null)} className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 cursor-pointer" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Or Paste Prescription / Lab Report Text</label>
              <textarea rows="4" value={textInput} onChange={(e) => setTextInput(e.target.value)} placeholder="Example: Tab Metformin 500mg 1-0-1 after food, Tab Amlodipine 5mg 1-0-0 morning..." className={inputClasses} />
            </div>
            {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-sm">{error}</div>}
            <button type="submit" disabled={loading} className="w-full sm:w-auto bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white font-semibold px-6 py-2.5 rounded-lg transition cursor-pointer">{loading ? "Analyzing with AI..." : "Analyze Document"}</button>
          </form>
          {result && <div className="space-y-6">
            <div className="bg-teal-50 border border-teal-200 rounded-xl p-5"><h2 className="text-lg font-bold text-teal-900 mb-1">Summary</h2><p className="text-slate-700">{result.summary}</p></div>
            <div className="grid grid-cols-1 gap-5">{result.medicines.map((item, idx) => <div key={idx} className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-slate-100 pb-3"><h3 className="text-xl font-bold text-slate-900">{item.medicine_name}</h3><span className="text-xs font-semibold px-3 py-1 rounded-full bg-teal-100 text-teal-800">{item.before_or_after_food}</span></div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div><p className="font-semibold text-slate-500">Purpose</p><p className="text-slate-800 mt-0.5">{item.purpose}</p></div>
                <div><p className="font-semibold text-slate-500">Dosage &amp; Timing</p><p className="text-slate-800 mt-0.5">{item.dosage_timing}</p></div>
                <div className="md:col-span-2 bg-rose-50 border border-rose-100 rounded-lg p-3"><p className="font-semibold text-rose-800">Warnings &amp; Precautions</p><p className="text-rose-900 mt-0.5">{item.warnings}</p></div>
                {item.doctor_questions?.length > 0 && <div className="md:col-span-2"><p className="font-semibold text-slate-500 mb-1">Questions to Ask Your Doctor</p><ul className="list-disc list-inside space-y-1 text-slate-800">{item.doctor_questions.map((q, qIdx) => <li key={qIdx}>{q}</li>)}</ul></div>}
              </div>
            </div>)}</div>
          </div>}
        </>}

        {activeTab === "diet" && <section className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-xl font-bold text-slate-900">A simple day of meals</h2>
            <p className="text-slate-600 text-sm mt-1 mb-5">Suggestions use the medicines and health context from your most recent saved analysis.</p>
            <button onClick={generateDiet} disabled={dietLoading} className="bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white font-semibold px-5 py-2.5 rounded-lg transition">{dietLoading ? "Preparing your suggestions..." : "Create my daily plan"}</button>
          </div>
          {dietError && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{dietError}</div>}
          {diet && <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[{ title: "Breakfast", value: diet.breakfast, icon: "☀" }, { title: "Lunch", value: diet.lunch, icon: "◉" }, { title: "Dinner", value: diet.dinner, icon: "☾" }].map((meal) => <article key={meal.title} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm"><div className="text-teal-700 text-2xl mb-3" aria-hidden="true">{meal.icon}</div><h3 className="font-bold text-slate-900 mb-2">{meal.title}</h3><p className="text-sm leading-6 text-slate-700">{meal.value}</p></article>)}
            </div>
            <article className="bg-rose-50 border border-rose-200 rounded-xl p-5"><h3 className="font-bold text-rose-900 mb-2">Foods to Avoid or Limit</h3><ul className="list-disc list-inside space-y-2 text-sm text-rose-900">{diet.foods_to_avoid.map((item, index) => <li key={index}>{item}</li>)}</ul></article>
            <p className="text-xs text-slate-500">General food suggestions only. Check with your care team about dietary restrictions specific to you.</p>
          </>}
        </section>}

        {activeTab === "chat" && <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-100"><h2 className="text-xl font-bold text-slate-900">Ask MedClarity</h2><p className="text-sm text-slate-600 mt-1">Ask about a medicine or its instructions from your saved history.</p></div>
          <div className="min-h-72 max-h-[28rem] overflow-y-auto p-5 space-y-4" aria-live="polite">
            {messages.length === 0 && <div className="text-center text-slate-500 text-sm py-10">For example: “When should I take my morning medicine?”</div>}
            {messages.map((message, index) => <div key={index} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}><div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${message.role === "user" ? "bg-teal-600 text-white rounded-br-sm" : "bg-slate-100 text-slate-800 rounded-bl-sm"}`}>{message.text}</div></div>)}
            {chatLoading && <div className="text-sm text-slate-500">MedClarity is checking your saved history…</div>}
            {chatError && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-sm">{chatError}</div>}
          </div>
          <form onSubmit={sendQuestion} className="flex gap-2 p-4 border-t border-slate-100">
            <label htmlFor="chat-question" className="sr-only">Your question</label>
            <input id="chat-question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask a question about your medicines…" className={inputClasses} maxLength={2000} />
            <button type="submit" disabled={chatLoading || !question.trim()} className="shrink-0 bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white font-semibold px-5 py-2 rounded-lg">Send</button>
          </form>
        </section>}

        {activeTab === "symptoms" && <section className="space-y-5">
          <form onSubmit={saveSymptom} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Daily symptom check-in</h2>
              <p className="text-sm text-slate-600 mt-1">Log how you feel. You can add one or more symptoms in your own words.</p>
            </div>
            <div>
              <label htmlFor="symptom" className="block text-sm font-semibold text-slate-700 mb-1">Symptoms today</label>
              <textarea id="symptom" required maxLength={1000} rows="3" value={symptom} onChange={(e) => setSymptom(e.target.value)} placeholder="Example: Mild dizziness after breakfast" className={inputClasses} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="severity" className="block text-sm font-semibold text-slate-700 mb-1">Severity (1 = mild, 10 = severe)</label>
                <select id="severity" value={severity} onChange={(e) => setSeverity(e.target.value)} className={inputClasses}>{Array.from({ length: 10 }, (_, i) => i + 1).map((value) => <option key={value} value={value}>{value}</option>)}</select>
              </div>
              <div>
                <label htmlFor="mood" className="block text-sm font-semibold text-slate-700 mb-1">Mood (optional)</label>
                <select id="mood" value={mood} onChange={(e) => setMood(e.target.value)} className={inputClasses}>
                  <option value="">Choose a mood</option><option>Good</option><option>Okay</option><option>Low</option><option>Anxious</option><option>Irritable</option><option>Other</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="symptom-notes" className="block text-sm font-semibold text-slate-700 mb-1">Anything else to note? (optional)</label>
              <input id="symptom-notes" maxLength={2000} value={symptomNotes} onChange={(e) => setSymptomNotes(e.target.value)} placeholder="When it started, or anything that makes it better or worse" className={inputClasses} />
            </div>
            {symptomError && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-sm" role="alert">{symptomError}</div>}
            {symptomSaved && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2 rounded-lg text-sm" role="status">Your check-in was saved.</div>}
            <div className="flex flex-col sm:flex-row gap-3">
              <button type="submit" disabled={symptomSaving || !symptom.trim()} className="bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white font-semibold px-5 py-2.5 rounded-lg">{symptomSaving ? "Saving…" : "Save Today’s Check-In"}</button>
              <button type="button" onClick={checkSideEffects} disabled={sideEffectLoading} className="bg-white border border-teal-600 text-teal-800 hover:bg-teal-50 disabled:opacity-60 font-semibold px-5 py-2.5 rounded-lg">{sideEffectLoading ? "Reviewing your symptoms…" : "Check My Side Effects"}</button>
            </div>
          </form>
          {sideEffectResult && <div className="space-y-4">
            <div className={`rounded-xl border p-5 ${sideEffectResult.consult_doctor ? "bg-amber-50 border-amber-300" : "bg-teal-50 border-teal-200"}`}>
              <div className="flex flex-wrap items-center gap-2 mb-2"><h3 className="font-bold text-slate-900">Check-in guidance</h3><span className={`text-xs font-semibold px-3 py-1 rounded-full ${sideEffectResult.consult_doctor ? "bg-amber-200 text-amber-950" : "bg-teal-100 text-teal-900"}`}>{sideEffectResult.consult_doctor ? "Consider contacting your doctor" : "No doctor follow-up flagged"}</span></div>
              <p className="text-sm text-slate-700">{sideEffectResult.guidance}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5"><h3 className="font-bold text-slate-900 mb-2">A few follow-up questions</h3><ol className="list-decimal list-inside space-y-2 text-sm text-slate-700">{sideEffectResult.follow_up_questions.map((item, index) => <li key={index}>{item}</li>)}</ol></div>
          </div>}
          <p className="text-xs text-slate-500">This check-in cannot determine whether a medicine caused a symptom. For severe or rapidly worsening symptoms, seek urgent medical care.</p>
        </section>}
      </div>
    </div>
  );
}

export default App;
