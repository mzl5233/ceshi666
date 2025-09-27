// AI生成处理器
export async function handleAiGenerate(request, env) {
    if (request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405 });
    }

    try {
        const { prompt, model = 'gemini-1.5-flash' } = await request.json();

        if (!prompt) {
            return new Response(
                JSON.stringify({ error: 'Prompt is required' }),
                { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
        }

        // 获取Gemini API密钥
        const apiKey = env.GEMINI_API_KEY;
        if (!apiKey) {
            return new Response(
                JSON.stringify({ error: 'Gemini API key not configured' }),
                { status: 500, headers: { 'Content-Type': 'application/json' } }
            );
        }

        // 调用Gemini API
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

        const requestBody = {
            contents: [{
                parts: [{ text: prompt }]
            }]
        };

        const apiResponse = await fetch(geminiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });

        if (!apiResponse.ok) {
            const errorText = await apiResponse.text();
            console.error('Gemini API error:', errorText);
            return new Response(
                JSON.stringify({ error: 'AI API request failed', message: errorText }),
                { status: apiResponse.status, headers: { 'Content-Type': 'application/json' } }
            );
        }

        const responseData = await apiResponse.json();
        const text = responseData.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!text) {
            return new Response(
                JSON.stringify({ error: 'Failed to extract text from AI response' }),
                { status: 500, headers: { 'Content-Type': 'application/json' } }
            );
        }

        return new Response(
            JSON.stringify({ text, response: text }),
            { headers: { 'Content-Type': 'application/json' } }
        );

    } catch (error) {
        console.error('AI generation error:', error);
        return new Response(
            JSON.stringify({ error: 'Internal Server Error', message: error.message }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}