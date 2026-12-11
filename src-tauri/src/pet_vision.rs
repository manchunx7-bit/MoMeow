use reqwest::{redirect::Policy, Client, Url};
use serde::Serialize;
use std::{net::IpAddr, time::Duration};

const MAX_RESPONSE_BYTES: usize = 256 * 1024;

#[derive(Serialize)]
pub(crate) struct CompletionReply {
    status: u16,
    body: String,
}

fn is_loopback(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("");
    let address = host.trim_start_matches('[').trim_end_matches(']');
    host == "localhost" || address.parse::<IpAddr>().is_ok_and(|ip| ip.is_loopback())
}

fn validate_endpoint(endpoint: &str) -> Result<Url, String> {
    let url = Url::parse(endpoint).map_err(|_| "服务地址无效。")?;
    if url.scheme() != "https" && !(url.scheme() == "http" && is_loopback(&url)) {
        return Err("远程服务请使用 HTTPS，本机服务可使用 http://localhost。".into());
    }
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.path().ends_with("/chat/completions")
    {
        return Err("请核对 Chat Completions 服务地址。".into());
    }
    Ok(url)
}

fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "等待视觉服务超时，请确认模型已加载后重试。".into()
    } else {
        "连接视觉服务失败，请检查服务地址、网络和证书。".into()
    }
}

async fn post_completion(
    endpoint: Url,
    api_key: String,
    body: String,
) -> Result<CompletionReply, String> {
    // The updater also uses ring, but may not run before the first photo is imported.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let mut builder = Client::builder();
    if is_loopback(&endpoint) {
        builder = builder.no_proxy();
    }
    let client = builder
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|_| "无法初始化视觉服务连接。")?;
    let mut request = client
        .post(endpoint)
        .header("Content-Type", "application/json");
    if !api_key.is_empty() {
        request = request.bearer_auth(api_key);
    }
    let mut response = request.body(body).send().await.map_err(network_error)?;
    let status = response.status();
    let mut bytes = Vec::new();
    if status.is_success() {
        while let Some(chunk) = response.chunk().await.map_err(network_error)? {
            if chunk.len() > MAX_RESPONSE_BYTES - bytes.len() {
                return Err("视觉服务返回的数据过大，请检查模型和接口地址。".into());
            }
            bytes.extend_from_slice(&chunk);
        }
    }
    Ok(CompletionReply {
        status: status.as_u16(),
        body: String::from_utf8(bytes).map_err(|_| "视觉服务返回了无效文本。")?,
    })
}

/// Direct native transport so an explicitly chosen provider need not enable browser CORS.
#[tauri::command]
pub(crate) async fn pet_vision_request(
    window: tauri::WebviewWindow,
    endpoint: String,
    api_key: String,
    body: String,
) -> Result<CompletionReply, String> {
    if window.label() != crate::PANEL {
        return Err("请从猫窝的形象编辑器发起识别。".into());
    }
    if body.len() > 2 * 1024 * 1024 + 8192 || api_key.len() > 8192 {
        return Err("识别请求过大，请缩小照片后重试。".into());
    }
    post_completion(validate_endpoint(&endpoint)?, api_key, body).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::thread;

    #[test]
    fn native_request_delivers_only_to_the_selected_endpoint() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let endpoint = format!(
            "http://{}/v1/chat/completions",
            listener.local_addr().unwrap()
        );
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(&stream);
            let mut first_line = String::new();
            reader.read_line(&mut first_line).unwrap();
            assert_eq!(first_line, "POST /v1/chat/completions HTTP/1.1\r\n");
            let headers: Vec<_> = reader
                .by_ref()
                .lines()
                .map(Result::unwrap)
                .take_while(|line| !line.is_empty())
                .collect();
            assert!(headers
                .iter()
                .any(|h| h.eq_ignore_ascii_case("authorization: Bearer sample-key")));
            let mut body = [0; 2];
            reader.read_exact(&mut body).unwrap();
            assert_eq!(&body, b"{}");
            stream.write_all(b"HTTP/1.1 307 Temporary Redirect\r\nLocation: http://127.0.0.1:1/elsewhere\r\nContent-Length: 0\r\n\r\n").unwrap();
        });
        let reply = tauri::async_runtime::block_on(post_completion(
            validate_endpoint(&endpoint).unwrap(),
            "sample-key".into(),
            "{}".into(),
        ))
        .unwrap();
        server.join().unwrap();
        assert_eq!(reply.status, 307);
        assert!(reply.body.is_empty());
    }
}
