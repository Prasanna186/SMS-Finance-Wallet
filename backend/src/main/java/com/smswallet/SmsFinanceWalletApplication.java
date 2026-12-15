package com.smswallet;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class SmsFinanceWalletApplication {
    public static void main(String[] args) {
        SpringApplication.run(SmsFinanceWalletApplication.class, args);
    }
}
