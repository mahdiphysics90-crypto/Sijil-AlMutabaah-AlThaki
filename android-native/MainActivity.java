package com.smartschool.followup;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SmartSchoolPrintPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
