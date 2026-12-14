# Redmine 問い合わせ連携（#359）

- `CONTACT_ENABLED=true` と必要な設定がそろうまで、既存の連絡先だけを表示する。ブラウザに API キーを渡さない。
- `CONTACT_SITE_ORIGIN` はフォームを置く正規 HTTPS origin、`CONTACT_REDMINE_URL` は Redmine の HTTPS origin。
- `CONTACT_REDMINE_TRACKER_ID` は「要望」、`CONTACT_REDMINE_SOURCE_FIELD_ID` は「起票元」、`CONTACT_REDMINE_NUMBER_FIELD_ID` は「問い合わせ番号」のライブ環境の ID。対象プロジェクトは `pokenae-web`。問い合わせ番号はフィルター設定を維持する。
- `CONTACT_REDMINE_API_KEY` は公開フォーム専用ユーザーのサーバー側シークレット。管理者や個人用キーを共有しない。ロールは対象プロジェクトだけに付与し、起票と自分の非公開チケットの照会に必要な範囲に限定する。Redmine のフィルター応答が対象番号を返すことを確認する。
- 本文と任意の返信先は非公開チケットに保存する。氏名やメールを問い合わせ番号・題名に入れない。運用開始前にプライバシー案内、通知先、公開権限、保存期間を確認する。
- 初期実装は単一Webプロセス前提。同時送信と短時間の連打をプロセス内で抑止し、再送は Redmine 上の問い合わせ番号を照会する。複数レプリカで稼働する場合は、共有ストレージで重複防止とレート制限を行う。
- 開発で「ツール・Webアプリ・記事・その他」の種類選択と公開済み対象への絞り込み、同じ番号の再送、非公開範囲、API障害後の再送を確認。専用キーが設定された環境でのみ有効化し、本番は許可されたテストチケットで確認する。問題があれば `CONTACT_ENABLED` を無効に戻す。
- VPS の通常デプロイでは、GitHub の production Environment に同名の Variables と、Secret CONTACT_REDMINE_API_KEY を設定する。キーは分離したファイルとして受け渡す。手動で production Compose を使う場合は、連携を無効にする場合も権限 0600 の空ファイル secrets/contact_redmine_api_key を用意する。
