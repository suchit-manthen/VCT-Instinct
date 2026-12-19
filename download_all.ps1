
$commands = Get-Content ".\download_commands.txt" |
    Where-Object { $_.Trim() -ne "" }

$maxParallel = 3

$jobs = @()

foreach ($command in $commands) {

    while (@($jobs | Where-Object {
        $_.State -eq "Running"
    }).Count -ge $maxParallel) {
        Start-Sleep -Seconds 2
    }

    $jobs = @($jobs | Where-Object {
        $_.State -eq "Running"
    })

    $jobs += Start-Job -ArgumentList $command -ScriptBlock {
        param($cmd)
        Invoke-Expression $cmd
    }
}

$jobs | Wait-Job | Out-Null

$jobs | Receive-Job

$jobs | Remove-Job

Write-Host "All downloads finished."
