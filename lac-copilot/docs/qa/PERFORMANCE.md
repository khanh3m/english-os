# Benchmark — REVIEW
3cc58a6257097060ddb2d2629e86fb6319d58afd → ed1db9fe91289ae1b921673c1ca9d3e2e1a7df3b

|Metric|Before|After|Δ %|Assessment|
|---|---:|---:|---:|---|
|executionMs|680.4066|684.7446|0.64|OK|
|peakRSSMiB|90.3555|89.3789|-1.08|OK|
|union-100.medianMs|0.0210|0.0240|14.29|OK|
|union-100.p95Ms|0.0510|0.0530|3.92|OK|
|union-100.opsSec|47619.0476|41666.6667|-12.5|ANOMALY|
|union-1000.medianMs|0.0860|0.0860|0.0|ANOMALY|
|union-1000.p95Ms|0.1770|0.1290|-27.12|OK|
|union-1000.opsSec|11627.9070|11627.9070|0.0|OK|
|union-10000.medianMs|0.5520|0.5480|-0.72|OK|
|union-10000.p95Ms|1.4970|1.0320|-31.06|ANOMALY|
|union-10000.opsSec|1811.5942|1824.8175|0.73|OK|
|parse-audit-7.medianMs|0.1670|0.1620|-2.99|ANOMALY|
|parse-audit-7.p95Ms|0.3330|0.3310|-0.6|ANOMALY|
|parse-audit-7.opsSec|5988.0240|6172.8395|3.09|OK|
|parse-audit-700.medianMs|4.9080|4.9090|0.02|OK|
|parse-audit-700.p95Ms|5.6120|8.7530|55.97|INCONCLUSIVE|
|parse-audit-700.opsSec|203.7490|203.7075|-0.02|OK|
