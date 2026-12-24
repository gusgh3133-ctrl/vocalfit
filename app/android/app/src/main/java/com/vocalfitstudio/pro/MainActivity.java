package com.vocalfitstudio.pro;

import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 자료 보호: 화면 캡처·화면 녹화를 막아요 (캡처하면 검은 화면이 저장돼요)
        // 스토어에 올리는 release 빌드에서만 막고, Android Studio ▶로 설치한 개발용 빌드는
        // 플레이 스토어 스크린샷을 찍을 수 있게 열어 둬요.
        boolean devBuild = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (!devBuild) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        }
    }
}
