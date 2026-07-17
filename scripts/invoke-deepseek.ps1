$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$WarningPreference = "SilentlyContinue"
$InformationPreference = "SilentlyContinue"

$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
$envelope = $null

try {
    $apiKey = [string]$env:BODY_INC_DEEPSEEK_KEY
    $requestBodyBase64 = [string]$env:BODY_INC_DEEPSEEK_BODY_B64
    if ([string]::IsNullOrWhiteSpace($apiKey) -or [string]::IsNullOrWhiteSpace($requestBodyBase64)) {
        throw "transport_input_invalid"
    }

    $requestBodyBytes = [Convert]::FromBase64String($requestBodyBase64)
    $headers = @{ Authorization = "Bearer $apiKey" }
    $webResponse = Invoke-WebRequest `
        -Uri "https://api.deepseek.com/chat/completions" `
        -Method Post `
        -Headers $headers `
        -ContentType "application/json; charset=utf-8" `
        -Body $requestBodyBytes `
        -TimeoutSec 18 `
        -UseBasicParsing
    $rawContentStream = $webResponse.RawContentStream
    if ($null -eq $rawContentStream) {
        throw "transport_response_invalid"
    }
    if ($rawContentStream.CanSeek) {
        $rawContentStream.Position = 0
    }
    $responseBuffer = New-Object System.IO.MemoryStream
    try {
        $rawContentStream.CopyTo($responseBuffer)
        $responseBytes = $responseBuffer.ToArray()
    } finally {
        $responseBuffer.Dispose()
    }
    $responseText = [System.Text.Encoding]::UTF8.GetString($responseBytes)
    $response = $responseText | ConvertFrom-Json
    $envelope = [ordered]@{ ok = $true; data = $response }
} catch {
    $reason = "deepseek_network"
    $statusCode = $null
    try {
        if ($null -ne $_.Exception.Response -and $null -ne $_.Exception.Response.StatusCode) {
            $statusCode = [int]$_.Exception.Response.StatusCode
        }
    } catch {
        $statusCode = $null
    }

    if ($null -ne $statusCode) {
        $reason = "deepseek_$statusCode"
    } elseif ($_.Exception -is [System.Net.WebException] -and $_.Exception.Status -eq [System.Net.WebExceptionStatus]::Timeout) {
        $reason = "deepseek_timeout"
    } elseif ($_.Exception.Message -in @("transport_input_invalid", "transport_response_invalid")) {
        $reason = "deepseek_transport"
    }
    $envelope = [ordered]@{ ok = $false; reason = $reason }
} finally {
    Remove-Item Env:\BODY_INC_DEEPSEEK_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:\BODY_INC_DEEPSEEK_BODY_B64 -ErrorAction SilentlyContinue
}

try {
    $jsonEnvelope = $envelope | ConvertTo-Json -Depth 24 -Compress
} catch {
    $jsonEnvelope = '{"ok":false,"reason":"deepseek_transport"}'
}
[Console]::Out.WriteLine($jsonEnvelope)
